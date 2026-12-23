import { DatabaseSync } from "node:sqlite";

const createTables = `
	CREATE TABLE metadata (key TEXT PRIMARY KEY, value TEXT NOT NULL CHECK (json_valid(value))) WITHOUT ROWID;
	CREATE TABLE records (
		collection TEXT NOT NULL, position INTEGER NOT NULL, record TEXT NOT NULL CHECK (json_valid(record)),
		id TEXT GENERATED ALWAYS AS (record ->> '$.id') VIRTUAL,
		PRIMARY KEY (collection, position)
	) WITHOUT ROWID;
	CREATE INDEX records_id ON records(collection, id);

	CREATE TABLE routes (id TEXT PRIMARY KEY, template TEXT NOT NULL UNIQUE, workspace TEXT, object_view INTEGER NOT NULL) WITHOUT ROWID;
	CREATE INDEX routes_workspace ON routes(workspace);
	CREATE TABLE route_labels (route_id TEXT NOT NULL REFERENCES routes, label TEXT COLLATE NOCASE NOT NULL,
		PRIMARY KEY (route_id, label)) WITHOUT ROWID;
	CREATE INDEX labels_name ON route_labels(label);
	CREATE TABLE route_kinds (route_id TEXT NOT NULL REFERENCES routes, kind TEXT NOT NULL, PRIMARY KEY (route_id, kind)) WITHOUT ROWID;
	CREATE INDEX kinds_name ON route_kinds(kind);
	CREATE TABLE route_page_types (route_id TEXT NOT NULL REFERENCES routes, page_type TEXT NOT NULL,
		PRIMARY KEY (route_id, page_type)) WITHOUT ROWID;
	CREATE INDEX page_types_name ON route_page_types(page_type);
	CREATE TABLE route_evidence (route_id TEXT NOT NULL REFERENCES routes, mode TEXT NOT NULL, status TEXT NOT NULL,
		PRIMARY KEY (route_id, mode)) WITHOUT ROWID;
	CREATE INDEX evidence_mode_status ON route_evidence(mode, status);

	CREATE TABLE controls (
		id TEXT PRIMARY KEY, workspace TEXT NOT NULL, label TEXT COLLATE NOCASE NOT NULL, type TEXT NOT NULL,
		parent_control_id TEXT REFERENCES controls DEFERRABLE INITIALLY DEFERRED, parent_route_id TEXT REFERENCES routes, parent_label TEXT
	) WITHOUT ROWID;
	CREATE INDEX controls_label ON controls(label, workspace);
	CREATE TABLE control_modes (
		control_id TEXT NOT NULL REFERENCES controls, mode TEXT NOT NULL, destination_route_id TEXT REFERENCES routes,
		observed INTEGER NOT NULL, PRIMARY KEY (control_id, mode)
	) WITHOUT ROWID;
	CREATE INDEX control_destinations ON control_modes(destination_route_id, mode);
	CREATE INDEX control_mode_access ON control_modes(mode, observed);

	CREATE TABLE observations (
		id TEXT PRIMARY KEY, route_id TEXT REFERENCES routes, control_id TEXT REFERENCES controls, mode TEXT NOT NULL,
		scope TEXT NOT NULL, status TEXT NOT NULL, source TEXT NOT NULL, destination_route_id TEXT REFERENCES routes
	) WITHOUT ROWID;
	CREATE INDEX observations_route_mode ON observations(route_id, mode);
	CREATE INDEX observations_control_mode ON observations(control_id, mode);
	CREATE INDEX observations_source ON observations(source);
	CREATE TABLE relationships (id TEXT PRIMARY KEY, source_route_id TEXT NOT NULL REFERENCES routes,
		target_route_id TEXT NOT NULL REFERENCES routes, type TEXT NOT NULL, mode TEXT) WITHOUT ROWID;
	CREATE INDEX relationships_source ON relationships(source_route_id, type, mode);
	CREATE INDEX relationships_target ON relationships(target_route_id, type);

	CREATE VIEW resources AS SELECT id, record ->> '$.key' AS key, record ->> '$.kind' AS kind,
		record ->> '$.primary_route_id' AS primary_route_id, record FROM records WHERE collection = 'resources';
	CREATE VIEW workflows AS SELECT id, record ->> '$.key' AS key, record ->> '$.operation' AS operation,
		record FROM records WHERE collection = 'workflows';
`;

export function writeSqlite(catalog, filename) {
	const db = new DatabaseSync(filename);
	try {
		db.exec("PRAGMA foreign_keys = ON; PRAGMA page_size = 4096; BEGIN IMMEDIATE;");
		db.exec(createTables);
		const metadata = db.prepare("INSERT INTO metadata VALUES (?, ?)");
		const records = db.prepare("INSERT INTO records(collection, position, record) VALUES (?, ?, ?)");
		for (const [key, value] of Object.entries(catalog)) {
			if (Array.isArray(value)) value.forEach((entry, position) => records.run(key, position, JSON.stringify(entry)));
			else metadata.run(key, JSON.stringify(value));
		}
		const routes = db.prepare("INSERT INTO routes VALUES (?, ?, ?, ?)");
		const labels = db.prepare("INSERT INTO route_labels VALUES (?, ?)");
		const kinds = db.prepare("INSERT INTO route_kinds VALUES (?, ?)");
		const pageTypes = db.prepare("INSERT INTO route_page_types VALUES (?, ?)");
		const evidence = db.prepare("INSERT INTO route_evidence VALUES (?, ?, ?)");
		for (const route of catalog.routes) {
			routes.run(route.id, route.template, route.workspace, Number(route.object_view));
			for (const label of route.labels) labels.run(route.id, label);
			for (const kind of route.kinds) kinds.run(route.id, kind);
			for (const type of route.page_types) pageTypes.run(route.id, type);
			for (const [mode, { status }] of Object.entries(route.evidence)) evidence.run(route.id, mode, status);
		}
		const controls = db.prepare("INSERT INTO controls VALUES (?, ?, ?, ?, ?, ?, ?)");
		const controlModes = db.prepare("INSERT INTO control_modes VALUES (?, ?, ?, ?)");
		for (const control of catalog.controls) {
			controls.run(control.id, control.workspace, control.label, control.type, control.parent.control_id ?? null,
				control.parent.route_id ?? null, control.parent.label ?? null);
			for (const [mode, target] of Object.entries(control.destinations)) {
				controlModes.run(control.id, mode, target, Number(control.modes.includes(mode)));
			}
		}
		const observations = db.prepare("INSERT INTO observations VALUES (?, ?, ?, ?, ?, ?, ?, ?)");
		for (const obs of catalog.observations) {
			observations.run(obs.id, obs.route_id, obs.control_id, obs.mode, obs.scope, obs.status, obs.source, obs.destination_route_id);
		}
		const relationships = db.prepare("INSERT INTO relationships VALUES (?, ?, ?, ?, ?)");
		for (const { id, from, to, type, mode } of catalog.relationships) relationships.run(id, from, to, type, mode);
		db.exec("COMMIT;");
		return db.prepare("SELECT sqlite_version() AS version").get().version;
	} finally {
		db.close();
	}
}
