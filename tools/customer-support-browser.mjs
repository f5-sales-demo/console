// Chrome runs this function in a task tab. Keep its dependencies inside the function.
export function installSupportCheck(form) {
	const text = node => node?.textContent.trim();
	const dialog = title => [...document.querySelectorAll('[role="dialog"]')]
		.find(node => [...node.querySelectorAll("h1,h2,h3,h4")].some(heading => text(heading) === title));
	const drawer = () => dialog("Contact Support");
	const input = label => [...drawer().querySelectorAll("input[aria-label]")]
		.find(node => node.getAttribute("aria-label") === label);
	const assert = (value, message) => { if (!value) throw new Error(message); };
	const equal = (actual, expected, message) => assert(JSON.stringify(actual) === JSON.stringify(expected), message);
	const blocked = { requests: 0, submissions: 0 };
	const safe = (method, url) => {
		if (/^(GET|HEAD|OPTIONS)$/i.test(method) && !/\/child_tenant\/support_tickets(?:[/?#]|$)/i.test(url)) return true;
		blocked.requests++;
		return false;
	};

	const originalFetch = window.fetch;
	window.fetch = function (resource, init) {
		if (!safe(init?.method ?? resource?.method ?? "GET", resource?.url ?? String(resource)))
			return Promise.reject(new Error("Chrome support sweep blocked a write"));
		return originalFetch.call(this, resource, init);
	};
	const originalOpen = XMLHttpRequest.prototype.open;
	XMLHttpRequest.prototype.open = function (method, url, ...args) {
		if (!safe(method, String(url))) throw new Error("Chrome support sweep blocked a write");
		return originalOpen.call(this, method, url, ...args);
	};
	navigator.sendBeacon = () => { blocked.requests++; return false; };
	function denySubmission(event) {
		event?.preventDefault();
		event?.stopImmediatePropagation();
		blocked.submissions++;
	}
	HTMLFormElement.prototype.submit = () => denySubmission();
	HTMLFormElement.prototype.requestSubmit = () => denySubmission();
	document.addEventListener("submit", denySubmission, true);
	document.addEventListener("click", event => {
		if (text(event.target.closest("button,[role=button]")) === "Submit Request") denySubmission(event);
	}, true);

	function button(label, parent = document) {
		return [...parent.querySelectorAll("button,[role=button],a")].find(node => text(node) === label && node.getClientRects().length);
	}
	function click(label, parent) {
		const control = button(label, parent);
		assert(control, `Missing control ${label}`);
		control.click();
	}
	function options(label) {
		const field = input(label);
		assert(field && !field.disabled, `Missing enabled ${label} field`);
		if (field.getAttribute("aria-expanded") !== "true") field.click();
		const list = document.getElementById(field.getAttribute("aria-controls"));
		assert(list, `Missing ${label} dropdown`);
		return [...list.querySelectorAll('[role=option]:not([aria-disabled=true])')];
	}
	const labels = label => options(label).map(node => node.innerText.trim());
	function choose(label, value) {
		if (input(label)?.value === value) return;
		const option = options(label).find(node => node.innerText.trim() === value);
		assert(option, `Missing ${label} choice`);
		option.click();
		assert(input(label)?.value === value, `${label} selection did not settle`);
	}
	function clear(label) {
		const field = input(label);
		if (!field?.value) return;
		const control = field.closest(".form-control-group")?.querySelector('[aria-label="Clear Input or Reset Selection"]');
		assert(control, `Missing reset for ${label}`);
		control.click();
		assert(!input(label)?.value, `${label} reset did not settle`);
	}
	function fields() {
		return [...drawer().querySelectorAll("label")].map(node => text(node))
			.filter(label => !form.priorities.some(priority => priority.label === label));
	}
	function shape(workspace) {
		const expected = form.fields.filter(field => workspace.namespace.rule !== "omitted" || field.name !== "Namespace");
		equal(fields(), expected.map(field => field.required ? `*${field.name}` : field.name)
			.map(label => label === "*Priority" ? "* Priority" : label), "Changed drawer fields or required markers");
		for (const label of ["Workspace", "Namespace", "Type", "Topic"]) {
			if (label !== "Namespace" || workspace.namespace.rule !== "omitted")
				assert(input(label).required, `Changed required state for ${label}`);
		}
	}
	const ordinary = value => !["system", "shared"].includes(value);
	let ordinaryNamespaces;
	function selectWorkspace(workspace) {
		clear("Topic");
		clear("Type");
		clear("Workspace");
		assert(!input("Workspace").value && !input("Type").value && !input("Namespace") && !input("Topic"), "Changed initial layout");
		choose("Workspace", workspace.label);
	}
	function namespaceReady(workspace) {
		const field = input("Namespace");
		if (workspace.namespace.rule === "omitted") return !field;
		if (!field || field.disabled || field.closest('[aria-busy="true"]')) return false;
		if (field.getAttribute("aria-expanded") !== "true") field.click();
		const list = document.getElementById(field.getAttribute("aria-controls"));
		const expected = workspace.namespace.built_ins.length + workspace.namespace.tenant_specific_count;
		return Boolean(list && !list.matches('[aria-busy="true"]')
			&& list.querySelectorAll('[role=option]:not([aria-disabled=true])').length === expected);
	}
	function branches(workspace) {
		const field = input("Namespace");
		const { namespace } = workspace;
		const namespaces = field ? labels("Namespace") : [];
		assert(Boolean(field) === (namespace.rule !== "omitted"), "Changed Namespace visibility");
		equal(namespaces.filter(value => !ordinary(value)).sort(),
			namespace.built_ins.filter(value => !ordinary(value)).sort(), "Changed built-in namespaces");
		const allOrdinary = namespaces.filter(ordinary).sort();
		assert(namespaces.includes("default") === namespace.built_ins.includes("default"), "Changed default namespace eligibility");
		if (namespace.rule === "tenant") {
			ordinaryNamespaces ??= allOrdinary;
			equal(allOrdinary, ordinaryNamespaces, "Workspace filters the ordinary namespace set");
		}
		equal(allOrdinary.filter(value => value !== "default").length, namespace.tenant_specific_count, "Changed tenant namespace count");
		if (field?.getAttribute("aria-expanded") === "true") field.click();
		const result = { workspace: workspace.label, namespaces: namespaces.length, discovered: 0, exercised: 0, priorities: 0 };
		for (const name of field ? namespaces : [null]) {
			clear("Topic");
			clear("Type");
			if (name !== null) choose("Namespace", name);
			const types = labels("Type");
			equal(types, Object.keys(form.types), "Changed Type choices");
			for (const type of types) {
				clear("Topic");
				choose("Type", type);
				const topics = labels("Topic");
				equal(topics, form.types[type], "Changed Topic choices");
				result.discovered += topics.length;
				for (const topic of topics) {
					choose("Topic", topic);
					shape(workspace);
					result.exercised++;
					const radios = [...drawer().querySelectorAll('input[type="radio"]')];
					equal(radios.map(radio => ({ value: radio.value, label: text(radio.labels[0]) })), form.priorities, "Changed Priority choices");
					for (const radio of radios) {
						if (!radio.checked) radio.click();
						assert(radio.checked, "Priority selection did not settle");
						shape(workspace);
						result.priorities++;
					}
				}
			}
		}
		clear("Topic");
		clear("Type");
		clear("Namespace");
		return result;
	}

	function checkLayout(workspace) {
		if (input("Namespace")) choose("Namespace", labels("Namespace")[0]);
		choose("Type", "Account Support");
		choose("Topic", "Billing");
		assert(!drawer().querySelector('input[type=radio]:checked'), "Priority unexpectedly preselected");
		const ongoing = drawer().querySelector("#request-form-ongoing");
		assert(ongoing && ongoing.checked === form.defaults.ongoing, "Changed ongoing default");
		ongoing.click();
		assert(ongoing.checked !== form.defaults.ongoing, "Ongoing selection did not settle");
		ongoing.click();
		const zoneDefault = input("Timezone").value;
		const timezones = labels("Timezone");
		equal(timezones, form.timezones, "Changed timezone choices");
		assert(!zoneDefault || timezones.includes(zoneDefault), "Timezone default is outside the dropdown");
		for (const zone of timezones) {
			choose("Timezone", zone);
			shape(workspace);
		}
		clear("Timezone");
		assert(input("Timezone").value === "", "Timezone did not clear");
		const file = drawer().querySelector('input[type="file"]');
		equal(file?.accept.split(","), form.attachments.input_accept, "Changed attachment chooser formats");
		assert(!file.multiple && text(drawer()).includes(`${form.attachments.total_mb} MB`), "Changed attachment limits");
		choose("Type", "Technical Support");
		assert(!input("Topic").value, "Changed Topic reset on Type change");
		clear("Type");
		assert(!input("Topic"), "Clearing Type did not remove Topic");
		clear("Workspace");
		assert(!input("Namespace"), "Clearing Workspace did not remove Namespace");
		return { timezones, zoneDefault };
	}

	window.__consoleSupportCheck = {
		blocked, button, click, drawer, dialog, labels, selectWorkspace, namespaceReady, branches, checkLayout,
	};
}
