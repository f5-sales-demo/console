import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { setTimeout as delay } from "node:timers/promises";
import { load } from "js-yaml";
import { installSupportCheck } from "./customer-support-browser.mjs";

const form = load(readFileSync(new URL("../docs/form-discovery/customer_support.yaml", import.meta.url), "utf8"));
const origin = process.argv[2];
assert.match(origin ?? "", /^https:\/\/[a-z0-9-]+\.console\.ves\.volterra\.io$/, "Provide the approved, signed-in Console origin");
const apple = (script, ...args) => execFileSync("osascript", ["-", ...args], {
	input: `on run argv\n${script}\nend run\n`, encoding: "utf8", timeout: 120_000,
}).trim();
const tab = apple(`
tell application "Google Chrome"
	repeat with chromeWindow in windows
		repeat with chromeTab in tabs of chromeWindow
			if (URL of chromeTab starts with (item 1 of argv) & "/web/") then
				set taskTab to make new tab at end of tabs of chromeWindow with properties {URL:(item 2 of argv)}
				set active tab index of chromeWindow to count tabs of chromeWindow
				return (id of taskTab) as text
			end if
		end repeat
	end repeat
end tell
error "Open a signed-in Console tab first"
`, origin, origin + "/web/home");
assert.match(tab, /^\d+$/);

const inTab = (action, ...args) => apple(`
tell application "Google Chrome"
	repeat with chromeWindow in windows
		repeat with chromeTab in tabs of chromeWindow
			if ((id of chromeTab) as text) is (item 1 of argv) then
				${action}
			end if
		end repeat
	end repeat
end tell
return "null"
`, tab, ...args);
const run = expression => {
	const result = inTab("return execute chromeTab javascript (item 2 of argv)",
		`JSON.stringify((() => { try { return { value: (${expression}) }; } catch (error) { return { error: error.message }; } })())`);
	assert(result && result !== "null", "Chrome task tab or JavaScript from Apple Events is unavailable");
	const value = JSON.parse(result);
	if (value.error) throw new Error(value.error);
	return value.value;
};
const browser = expression => run(`(check => (${expression}))(window.__consoleSupportCheck)`);
async function waitFor(expression) {
	for (let attempt = 0; attempt < 60; attempt++) {
		if (browser(expression)) return;
		await delay(250);
	}
	throw new Error("Console control or route did not appear");
}

const pathIs = path => `location.origin === ${JSON.stringify(origin)} && location.pathname === ${JSON.stringify(path)}`;
const menu = 'document.querySelector("[ves-e2e-test=support-dropdown-btn]")';
const menuOption = `document.getElementById(${menu}.getAttribute("aria-controls"))?.querySelector('[role=option][aria-selected=true]')?.innerText.trim()`;
let priorApp;
function pressKey(code) {
	apple(`
tell application "Google Chrome"
	if ((id of active tab of front window) as text) is not (item 1 of argv) then error "Chrome task tab is no longer active"
end tell
tell application "System Events" to tell process "Google Chrome"
	if not frontmost then error "Chrome is no longer frontmost"
	key code ((item 2 of argv) as integer)
end tell
`, tab, String(code));
}
async function selectMenu(label) {
	assert(run(`(${menu}.focus(), document.activeElement === ${menu})`), "Support menu button did not receive focus");
	pressKey(36);
	await waitFor(`${menu}.getAttribute("aria-expanded") === "true"`);
	for (let index = 0; index < 10 && run(menuOption) !== label; index++) {
		pressKey(125);
		await delay(180);
	}
	assert.equal(run(menuOption), label, "Support menu option did not receive focus");
	pressKey(36);
}
async function cancelDrawer() {
	browser('check.click("Cancel", check.drawer())');
	await waitFor("!check.drawer()");
	await delay(350);
}

async function selectWorkspace(workspace) {
	const entry = JSON.stringify(workspace);
	browser(`check.selectWorkspace(${entry})`);
	try {
		await waitFor(`check.namespaceReady(${entry})`);
		await delay(250);
		await waitFor(`check.namespaceReady(${entry})`);
	} catch {
		throw new Error(`Namespace availability did not settle for ${workspace.label}`);
	}
}

try {
	await waitFor(`location.origin === ${JSON.stringify(origin)} && !!document.querySelector('button[ves-e2e-test=support-dropdown-btn]') && location.pathname === ${JSON.stringify("/web/home")}`);
	run(`(${installSupportCheck.toString()})(${JSON.stringify(form)})`);
	priorApp = apple('tell application "System Events" to return bundle identifier of first application process whose frontmost is true');
	apple('tell application "Google Chrome" to activate');
	await delay(250);
	await selectMenu("Contact Support");
	await waitFor("!!check.drawer()");
	assert.deepEqual(browser('check.labels("Workspace")'), form.workspaces.map(workspace => workspace.label));
	await cancelDrawer();
	await selectMenu("Get Help");
	await waitFor(pathIs(form.routes.get_help));
	browser('check.click("Create New Support Request")');
	await waitFor("!!check.drawer()");
	assert.deepEqual(browser('check.labels("Workspace")'), form.workspaces.map(workspace => workspace.label));
	await cancelDrawer();
	await selectMenu("Track Requests");
	await waitFor(pathIs(form.routes.requests));
	for (const tabLabel of form.request_tabs) {
		browser(`check.click(${JSON.stringify(tabLabel)})`);
		assert.equal(browser(`check.button(${JSON.stringify(tabLabel)}).getAttribute("aria-selected")`), "true");
	}
	browser('check.click("Add Request")');
	await waitFor("!!check.drawer()");
	const layouts = [];
	for (const workspace of [form.workspaces[0], form.workspaces.find(entry => entry.namespace.rule === "omitted")]) {
		await selectWorkspace(workspace);
		layouts.push(browser(`check.checkLayout(${JSON.stringify(workspace)})`));
	}
	assert.deepEqual(layouts[0].timezones, layouts[1].timezones);
	browser('check.click("via Phone", check.drawer())');
	await waitFor('!!check.dialog("Contact Us via Phone")');
	assert.equal(browser('check.dialog("Contact Us via Phone").querySelectorAll(\'a[href^="tel:"]\').length'), form.phone.links_observed);
	browser('check.click("Close", check.dialog("Contact Us via Phone"))');
	await waitFor('!check.dialog("Contact Us via Phone")');
	assert.deepEqual(browser('check.labels("Workspace")'), form.workspaces.map(workspace => workspace.label));
	const workspaces = [];
	for (const workspace of form.workspaces) {
		await selectWorkspace(workspace);
		workspaces.push(browser(`check.branches(${JSON.stringify(workspace)})`));
	}
	const blocked = browser("check.blocked");
	const result = {
		workspaces,
		timezone_selections: layouts.map(layout => layout.timezones.length),
		blocked,
	};
	assert.deepEqual(blocked, { requests: 0, submissions: 0 }, "Unexpected write attempt");
	const expected = form.verification;
	assert.equal(workspaces.reduce((sum, row) => sum + row.namespaces, 0), expected.workspace_namespace_choices);
	assert.equal(workspaces.reduce((sum, row) => sum + row.discovered, 0), expected.workspace_namespace_type_topic_paths);
	assert.equal(workspaces.reduce((sum, row) => sum + row.exercised, 0), expected.workspace_namespace_type_topic_paths);
	assert.equal(workspaces.reduce((sum, row) => sum + row.priorities, 0), expected.priority_combinations);
	assert.deepEqual(result.timezone_selections, expected.timezone_selections_by_layout);
	console.log(JSON.stringify(result));
} finally {
	try {
		inTab('close chromeTab\nreturn "null"');
	} finally {
		if (priorApp && priorApp !== "com.google.Chrome")
			apple('tell application id (item 1 of argv) to activate', priorApp);
	}
}
