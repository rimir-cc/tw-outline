/*\
title: $:/plugins/rimir/outline/test/test-keys.js
type: application/javascript
tags: [[$:/tags/test-spec]]

Tests for selection, configurable keys and structural operations of the $outline widget.

\*/
"use strict";

describe("outline selection and keys", function() {

	var SEL = "$:/temp/rimir/outline/selection/",
		KEYS = {z: 90, y: 89, up: 38, down: 40, left: 37, right: 39, tab: 9, escape: 27, enter: 13, del: 46};

	// Shortcut config (shadows of the plugin) copied into each test wiki
	function shortcutTiddlers() {
		return $tw.wiki.filterTiddlers("[all[shadows+tiddlers]prefix[$:/config/shortcuts/outline-]] " +
			"[all[shadows+tiddlers]tag[$:/tags/rimir/outline/BlockType]prefix[$:/plugins/rimir/outline/]] [[$:/tags/rimir/outline/BlockType]]").map(function(title) {
			return $tw.wiki.getTiddler(title).fields;
		});
	}

	function makeWiki(tiddlers) {
		var wiki = new $tw.Wiki();
		wiki.addTiddlers(shortcutTiddlers().concat(tiddlers || []));
		wiki.addIndexersToWiki();
		return wiki;
	}

	function findWidget(widget, type) {
		if(widget.parseTreeNode && widget.parseTreeNode.type === type) {
			return widget;
		}
		for(var i = 0; i < (widget.children || []).length; i++) {
			var found = findWidget(widget.children[i], type);
			if(found) {
				return found;
			}
		}
		return null;
	}

	function renderOutline(wiki, title) {
		var parser = wiki.parseText("text/vnd.tiddlywiki",
				"<$outline tiddler=\"" + title + "\"><$transclude $tiddler=\"" + title + "\" $mode=\"block\"/></$outline>",
				{parseAsInline: false}),
			root = wiki.makeWidget(parser, {document: $tw.fakeDocument}),
			container = $tw.fakeDocument.createElement("div");
		root.render(container, null);
		var r = {root: root, widget: findWidget(root, "outline"), wiki: wiki, title: title};
		r.widget.wake();
		// Re-render like the browser does after a change event
		r.refresh = function() {
			var changes = {};
			changes[title] = {modified: true};
			changes[SEL + title] = {modified: true};
			root.refresh(changes);
		};
		return r;
	}

	function key(r, keyCode, mods) {
		mods = mods || {};
		var ev = {
			keyCode: keyCode,
			key: mods.key,
			shiftKey: !!mods.shift, altKey: !!mods.alt, ctrlKey: !!mods.ctrl, metaKey: false,
			target: mods.target || r.widget.domNode,
			defaultPrevented: !!mods.defaultPrevented,
			prevented: false,
			stopped: false,
			preventDefault: function() { this.prevented = true; },
			stopPropagation: function() { this.stopped = true; }
		};
		r.widget.handleKeydown(ev);
		return ev;
	}

	function hasClass(el, cls) {
		return (el.attributes["class"] || "").split(" ").indexOf(cls) !== -1;
	}

	function selectedUnit(r) {
		var id = r.widget.selectedId;
		return id === -1 ? null : r.widget.units[id].unit;
	}

	function selectedSource(r) {
		var u = selectedUnit(r);
		return u ? r.widget.model.text.substring(u.start, u.end) : null;
	}

	function idOf(r, source) {
		var m = r.widget.model;
		for(var i = 0; i < m.units.length; i++) {
			if(m.text.substring(m.units[i].start, m.units[i].end) === source) {
				return i;
			}
		}
		return -1;
	}

	it("ships configurable default keys", function() {
		var wiki = makeWiki(),
			expected = {
				"outline-up": "Up", "outline-down": "Down", "outline-move-up": "alt-Up", "outline-move-down": "alt-Down",
				"outline-indent": "Tab", "outline-promote": "shift-Tab", "outline-edit": "Enter", "outline-menu": "alt-Enter", "outline-add": "ctrl-Enter",
				"outline-parent": "Left", "outline-child": "Right", "outline-up-deep": "ctrl-Up", "outline-down-deep": "ctrl-Down", "outline-edit-up": "ctrl-Up", "outline-edit-down": "ctrl-Down",
				"outline-open": "shift-Enter", "outline-clear": "Escape", "outline-save": "ctrl-Enter",
				"outline-continue": "Enter", "outline-newline": "shift-Enter", "outline-cancel": "Escape",
				"outline-help": "shift-slash", "outline-delete": "Delete", "outline-merge": "Backspace", "outline-merge-next": "Delete",
				"outline-undo": "ctrl-Z", "outline-redo": "ctrl-Y ctrl-shift-Z"
			};
		Object.keys(expected).forEach(function(name) {
			expect(name + "=" + wiki.getTiddlerText("$:/config/shortcuts/" + name)).toBe(name + "=" + expected[name]);
			expect($tw.wiki.getTiddlerText("$:/config/ShortcutInfo/" + name)).toBeTruthy();
		});
		var up = $tw.keyboardManager.parseKeyDescriptors("((outline-move-up))", {wiki: wiki});
		expect(up[0].keyCode).toBe(38);
		expect(up[0].altKey).toBe(true);
	});

	it("every shortcut is in exactly one key group, every group key is a shortcut", function() {
		var names = $tw.wiki.filterTiddlers("[all[shadows+tiddlers]removeprefix[$:/config/shortcuts/]prefix[outline-]]").sort(),
			grouped = [];
		$tw.wiki.getTiddlerList("$:/plugins/rimir/outline/key-groups").forEach(function(group) {
			expect($tw.wiki.getTiddler(group)).withContext(group).toBeTruthy();
			grouped = grouped.concat($tw.wiki.getTiddlerList(group));
		});
		expect(grouped.slice().sort()).toEqual(names);
	});

	it("? (any layout) and the help key toggle the key overview; Escape closes it before clearing", function() {
		var r = renderOutline(makeWiki([{title: "T", text: "* a\n* b"}]), "T"),
			HELP = "$:/temp/rimir/outline/help/T";
		// Nothing selected: the overview still opens
		var ev = key(r, 219, {shift: true, key: "?"});
		expect(ev.prevented).toBe(true);
		expect(r.wiki.getTiddlerText(HELP)).toBe("yes");
		key(r, 191, {shift: true, key: "?"});
		expect(r.wiki.tiddlerExists(HELP)).toBe(false);
		// The configured key (shift-slash), whatever character it types
		key(r, 191, {shift: true, key: "_"});
		expect(r.wiki.getTiddlerText(HELP)).toBe("yes");
		// Ctrl-? is not the typed character
		expect(key(r, 219, {ctrl: true, key: "?"}).prevented).toBe(false);
		r.widget.select(0);
		ev = key(r, KEYS.escape);
		expect(ev.prevented).toBe(true);
		expect(r.wiki.tiddlerExists(HELP)).toBe(false);
		expect(r.widget.selectedId).toBe(0);
		key(r, KEYS.escape);
		expect(r.widget.selectedId).toBe(-1);
	});

	it("the key overview shows every group and the current keys", function() {
		var html = $tw.wiki.renderTiddler("text/html", "$:/plugins/rimir/outline/ui/keys-table");
		$tw.wiki.getTiddlerList("$:/plugins/rimir/outline/key-groups").forEach(function(group) {
			expect(html).toContain($tw.wiki.getTiddler(group).fields.caption);
		});
		expect(html).toContain("<kbd>alt-Up</kbd>");
		expect(html).toContain("Select the parent unit");
		expect(html).not.toContain("Outline:");
		// Fixed block menu keys
		expect(html).toContain("<kbd>Home</kbd>");
		// A changed key shows at once
		$tw.wiki.addTiddler({title: "$:/config/shortcuts/outline-move-up", text: "ctrl-shift-K"});
		try {
			expect($tw.wiki.renderTiddler("text/html", "$:/plugins/rimir/outline/ui/keys-table")).toContain("<kbd>ctrl-shift-K</kbd>");
		} finally {
			$tw.wiki.deleteTiddler("$:/config/shortcuts/outline-move-up");
		}
	});

	it("the settings tab has a shortcut editor row for every outline key", function() {
		var html = $tw.wiki.renderTiddler("text/html", "$:/plugins/rimir/outline/settings");
		$tw.wiki.filterTiddlers("[all[shadows+tiddlers]removeprefix[$:/config/shortcuts/]prefix[outline-]]").forEach(function(name) {
			expect(html).withContext(name).toContain("<strong>" + name + "</strong>");
		});
	});

	it("delete asks first: yes deletes with the subtree, Escape and cancel keep it", function() {
		var r = renderOutline(makeWiki([{title: "T", text: "* a\n* b\n** b1\n* c"}]), "T");
		r.widget.select(r.widget.units.filter(function(e) { return e.unit.kind === "item"; })[1].unit.id);
		expect(key(r, KEYS.del).prevented).toBe(true);
		expect(r.widget.menu.entries.map(function(e) { return e.action; })).toEqual(["delete", "cancel"]);
		expect(r.widget.menu.active).toBe(0);
		key(r, KEYS.escape);
		expect(r.widget.menu).toBe(null);
		expect(r.wiki.getTiddlerText("T")).toBe("* a\n* b\n** b1\n* c");
		key(r, KEYS.del);
		key(r, KEYS.down);
		key(r, KEYS.enter);
		expect(r.wiki.getTiddlerText("T")).toBe("* a\n* b\n** b1\n* c");
		key(r, KEYS.del);
		key(r, KEYS.enter);
		expect(r.wiki.getTiddlerText("T")).toBe("* a\n* c");
	});

	it("delete on a heading with a section offers just the heading", function() {
		var r = renderOutline(makeWiki([{title: "T", text: "! A\n\nx\n\n! B\n\ny"}]), "T");
		r.widget.select(0);
		key(r, KEYS.del);
		expect(r.widget.menu.entries.map(function(e) { return e.action + ":" + (e.arg || ""); })).toEqual(["delete:", "delete:own", "cancel:"]);
		key(r, KEYS.down);
		key(r, KEYS.enter);
		expect(r.wiki.getTiddlerText("T")).toBe("x\n\n! B\n\ny");
	});

	it("quick delete of childless list items is a setting; read-only deletes nothing", function() {
		var r = renderOutline(makeWiki([{title: "T", text: "* a\n** a1\n* b\n* c"},
			{title: "$:/config/rimir/outline/quick-delete-items", text: "yes"}]), "T"),
			items = function() { return r.widget.units.filter(function(e) { return e.unit.kind === "item"; }); };
		r.widget.select(items()[2].unit.id);
		key(r, KEYS.del);
		expect(r.widget.menu).toBe(null);
		expect(r.wiki.getTiddlerText("T")).toBe("* a\n** a1\n* c");
		// With children it still asks
		r.refresh();
		r.widget.select(items()[0].unit.id);
		key(r, KEYS.del);
		expect(r.widget.menu).not.toBe(null);
		key(r, KEYS.escape);
		r.wiki.addTiddler({title: "$:/status/IsReadOnly", text: "yes"});
		r.widget.select(items()[1].unit.id);
		expect(key(r, KEYS.del).prevented).toBe(true);
		expect(r.widget.menu).toBe(null);
		expect(r.wiki.getTiddlerText("T")).toBe("* a\n** a1\n* c");
	});

	it("undo and redo the outline's own changes, with the selection", function() {
		var r = renderOutline(makeWiki([{title: "T", text: "* a\n* b\n** b1\n* c"}]), "T"),
			items = function() { return r.widget.units.filter(function(e) { return e.unit.kind === "item"; }); };
		r.widget.select(items()[1].unit.id);
		key(r, KEYS.del);
		key(r, KEYS.enter);
		expect(r.wiki.getTiddlerText("T")).toBe("* a\n* c");
		r.refresh();
		key(r, KEYS.down, {alt: true});
		expect(r.wiki.getTiddlerText("T")).toBe("* a\n* c");
		r.widget.select(items()[1].unit.id);
		key(r, KEYS.up, {alt: true});
		expect(r.wiki.getTiddlerText("T")).toBe("* c\n* a");
		r.refresh();
		expect(key(r, KEYS.z, {ctrl: true}).prevented).toBe(true);
		expect(r.wiki.getTiddlerText("T")).toBe("* a\n* c");
		r.refresh();
		key(r, KEYS.z, {ctrl: true});
		expect(r.wiki.getTiddlerText("T")).toBe("* a\n* b\n** b1\n* c");
		r.refresh();
		expect(selectedSource(r)).toBe("* b");
		// Nothing left to undo: the key is consumed, nothing changes
		expect(key(r, KEYS.z, {ctrl: true}).prevented).toBe(true);
		expect(r.wiki.getTiddlerText("T")).toBe("* a\n* b\n** b1\n* c");
		key(r, KEYS.y, {ctrl: true});
		expect(r.wiki.getTiddlerText("T")).toBe("* a\n* c");
		r.refresh();
		key(r, KEYS.z, {ctrl: true, shift: true});
		expect(r.wiki.getTiddlerText("T")).toBe("* c\n* a");
		r.refresh();
		// A new change empties the redo list
		key(r, KEYS.z, {ctrl: true});
		r.refresh();
		r.widget.select(items()[1].unit.id);
		key(r, KEYS.tab);
		expect(r.wiki.getTiddlerText("T")).toBe("* a\n** c");
		key(r, KEYS.y, {ctrl: true});
		expect(r.wiki.getTiddlerText("T")).toBe("* a\n** c");
	});

	it("undo drops a history that no longer fits, keeps the depth, does nothing read-only", function() {
		var r = renderOutline(makeWiki([{title: "T", text: "* a\n* b\n* c"},
			{title: "$:/config/rimir/outline/undo-depth", text: "2"}]), "T"),
			moveFirstDown = function() {
				r.refresh();
				r.widget.select(r.widget.units.filter(function(e) { return e.unit.kind === "item"; })[0].unit.id);
				key(r, KEYS.down, {alt: true});
			};
		moveFirstDown();
		moveFirstDown();
		moveFirstDown();
		expect(r.wiki.getTiddlerText("T")).toBe("* b\n* a\n* c");
		expect(JSON.parse(r.wiki.getTiddlerText("$:/temp/rimir/outline/undo/T")).undo.length).toBe(2);
		r.refresh();
		r.wiki.addTiddler({title: "$:/status/IsReadOnly", text: "yes"});
		key(r, KEYS.z, {ctrl: true});
		expect(r.wiki.getTiddlerText("T")).toBe("* b\n* a\n* c");
		r.wiki.deleteTiddler("$:/status/IsReadOnly");
		// Changed outside the outline: nothing is written, the history is gone
		r.wiki.addTiddler(new $tw.Tiddler(r.wiki.getTiddler("T"), {text: "* b\n* a\n* c\n* d"}));
		r.refresh();
		key(r, KEYS.z, {ctrl: true});
		expect(r.wiki.getTiddlerText("T")).toBe("* b\n* a\n* c\n* d");
		expect(r.wiki.tiddlerExists("$:/temp/rimir/outline/undo/T")).toBe(false);
	});

	it("double-click edits the unit under the pointer, a transclusion its line", function() {
		var r = renderOutline(makeWiki([{title: "T", text: "para\n\n{{X}}"}, {title: "X", text: "x"}]), "T"),
			node = r.widget.units[1].domNodes[0];
		r.widget.handleDblClick({target: node, preventDefault: function() {}});
		expect(r.widget.editor).not.toBe(null);
		expect(r.widget.editor.id).toBe(1);
		expect(r.wiki.getTiddlerText("$:/temp/rimir/outline/edit/T")).toBe("{{X}}");
	});

	it("select marks the unit and saves the selection", function() {
		var r = renderOutline(makeWiki([{title: "T", text: "* a\n* b"}]), "T");
		expect(r.widget.select(2)).toBe(true);
		expect(r.widget.selectedId).toBe(2);
		expect(hasClass(r.widget.units[2].domNodes[0], "rr-ol-selected")).toBe(true);
		var state = r.wiki.getTiddler(SEL + "T");
		expect(state.fields.start).toBe("4");
		expect(state.fields.index).toBe("2");
		r.widget.select(1);
		expect(hasClass(r.widget.units[2].domNodes[0], "rr-ol-selected")).toBe(false);
		expect(hasClass(r.widget.units[1].domNodes[0], "rr-ol-selected")).toBe(true);
	});

	it("arrows move in document order and skip units without DOM nodes", function() {
		var r = renderOutline(makeWiki([
			{title: "T", text: "* a\n\n<$list filter=\"x\">\n\n<$text text=\"t\"/>\n\n</$list>\n\npara"}
		]), "T");
		var listWidget = r.widget.units[2];
		expect(listWidget.unit.kind).toBe("widget");
		expect(listWidget.domNodes.length).toBe(0);
		// Down without a selection selects the first unit
		var ev = key(r, KEYS.down);
		expect(ev.prevented).toBe(true);
		expect(ev.stopped).toBe(true);
		expect(r.widget.selectedId).toBe(0);
		// Ctrl-Down: every unit, into the list
		key(r, KEYS.down, {ctrl: true});
		expect(r.widget.selectedId).toBe(1);
		key(r, KEYS.down);
		expect(selectedSource(r)).toBe("para");
		key(r, KEYS.down);
		expect(selectedSource(r)).toBe("para");
		key(r, KEYS.up, {ctrl: true});
		expect(r.widget.selectedId).toBe(1);
		r.widget.select(2);
		expect(r.widget.selectedId).toBe(1);
	});

	it("up/down treat a whole list as one block; ctrl-up/down step through its items", function() {
		var r = renderOutline(makeWiki([{title: "T", text: "! H\n\n* a\n** a1\n* b\n\npara\n\n# n\n\nend"}]), "T");
		function sel() { var u = selectedUnit(r); return u.kind === "list" ? "list:" + r.widget.model.text.substring(u.start, u.start + 1) : selectedSource(r); }
		r.widget.select(idOf(r, "! H"));
		key(r, KEYS.down);
		expect(sel()).toBe("list:*");
		// Down from the whole list: the block after it
		key(r, KEYS.down);
		expect(sel()).toBe("para");
		// Up from below: the whole list, then the block above it
		key(r, KEYS.up);
		expect(sel()).toBe("list:*");
		key(r, KEYS.up);
		expect(sel()).toBe("! H");
		// Inside a list: item by item; Down from the last item leaves the list
		r.widget.select(idOf(r, "* a"));
		key(r, KEYS.down);
		expect(sel()).toBe("** a1");
		key(r, KEYS.down);
		expect(sel()).toBe("* b");
		key(r, KEYS.up);
		expect(sel()).toBe("** a1");
		r.widget.select(idOf(r, "* b"));
		key(r, KEYS.down);
		expect(sel()).toBe("para");
		// From a list straight to the next list: selected as a whole when coming from below
		r.widget.select(idOf(r, "end"));
		key(r, KEYS.up);
		expect(sel()).toBe("list:#");
		key(r, KEYS.up);
		expect(sel()).toBe("para");
		// Ctrl-Up from below a list: its last item; Ctrl-Down from the list: its first item
		key(r, KEYS.up, {ctrl: true});
		expect(sel()).toBe("* b");
		r.widget.select(idOf(r, "! H"));
		key(r, KEYS.down);
		key(r, KEYS.down, {ctrl: true});
		expect(sel()).toBe("* a");
	});

	it("left/right select the parent and the first child", function() {
		var r = renderOutline(makeWiki([{title: "T", text: "! H\n\n* a\n** a1\n*** a1x\n* b\n\npara\n\n!! S\n\ns1"}]), "T");
		r.widget.select(idOf(r, "*** a1x"));
		expect(key(r, KEYS.left).prevented).toBe(true);
		expect(selectedSource(r)).toBe("** a1");
		key(r, KEYS.left);
		expect(selectedSource(r)).toBe("* a");
		// A top-level item: the whole list, then the heading
		key(r, KEYS.left);
		expect(selectedUnit(r).kind).toBe("list");
		key(r, KEYS.left);
		expect(selectedSource(r)).toBe("! H");
		// At the top: stays, still consumed
		expect(key(r, KEYS.left).prevented).toBe(true);
		expect(selectedSource(r)).toBe("! H");
		// Right mirrors Left: the list, its first item, then down the items
		key(r, KEYS.right);
		expect(selectedUnit(r).kind).toBe("list");
		key(r, KEYS.right);
		expect(selectedSource(r)).toBe("* a");
		key(r, KEYS.right);
		expect(selectedSource(r)).toBe("** a1");
		key(r, KEYS.right);
		expect(selectedSource(r)).toBe("*** a1x");
		key(r, KEYS.right);
		expect(selectedSource(r)).toBe("*** a1x");
		// A paragraph in a section: Left is the heading
		r.widget.select(idOf(r, "s1"));
		key(r, KEYS.left);
		expect(selectedSource(r)).toBe("!! S");
		key(r, KEYS.left);
		expect(selectedSource(r)).toBe("! H");
		// Nothing selected: not consumed
		r.widget.clearSelection();
		expect(key(r, KEYS.right).prevented).toBe(false);
	});

	it("enter edits the selected unit, also a transclusion line; shift-enter opens the target", function() {
		var r = renderOutline(makeWiki([{title: "T", text: "* a\n\n{{X}}"}, {title: "X", text: "x"}]), "T");
		r.widget.select(idOf(r, "* a"));
		expect(key(r, KEYS.enter).prevented).toBe(true);
		expect(r.widget.editor).not.toBe(null);
		expect(r.widget.editor.id).toBe(idOf(r, "* a"));
		r.widget.cancelEdit();
		var opened = [];
		r.widget.openTarget = function(t) { opened.push(t); return true; };
		r.widget.select(idOf(r, "{{X}}"));
		key(r, KEYS.enter, {shift: true, ctrl: true});
		expect(opened).toEqual(["X"]);
		expect(r.widget.editor).toBe(null);
		key(r, KEYS.enter);
		expect(opened).toEqual(["X"]);
		expect(r.widget.editor).not.toBe(null);
		expect(r.widget.editor.id).toBe(idOf(r, "{{X}}"));
	});

	it("escape clears, events already handled are ignored", function() {
		var r = renderOutline(makeWiki([{title: "T", text: "* a\n* b"}]), "T");
		r.widget.select(1);
		var ev = key(r, KEYS.down, {defaultPrevented: true});
		expect(ev.stopped).toBe(false);
		expect(r.widget.selectedId).toBe(1);
		ev = key(r, KEYS.escape);
		expect(ev.prevented).toBe(true);
		expect(r.widget.selectedId).toBe(-1);
		expect(r.wiki.tiddlerExists(SEL + "T")).toBe(false);
		// Without a selection Escape puts the outline to sleep; idle, keys pass through
		expect(key(r, KEYS.escape).prevented).toBe(true);
		expect(r.widget.awake).toBe(false);
		expect(r.widget.domNode.getAttribute("tabindex")).toBeFalsy();
		expect(r.widget.domNode.className).not.toContain("rr-ol-awake");
		expect(r.widget.units.length).toBe(0);
		expect(key(r, KEYS.escape).prevented).toBe(false);
		expect(key(r, KEYS.tab).prevented).toBe(false);
	});

	it("an idle outline ignores keys", function() {
		var r = renderOutline(makeWiki([{title: "T", text: "* a\n* b"}]), "T");
		r.widget.sleep();
		expect(key(r, KEYS.enter).prevented).toBe(false);
		expect(r.widget.editor).toBe(null);
	});

	it("selection follows moved unit", function() {
		var r = renderOutline(makeWiki([{title: "T", text: "* a\n* b"}]), "T");
		r.widget.select(idOf(r, "* b"));
		var ev = key(r, KEYS.up, {alt: true});
		expect(ev.prevented).toBe(true);
		expect(r.wiki.getTiddlerText("T")).toBe("* b\n* a");
		r.refresh();
		// The list and the moved item both start at 0: the item stays selected
		expect(selectedUnit(r).kind).toBe("item");
		expect(selectedSource(r)).toBe("* b");
		expect(hasClass(r.widget.units[r.widget.selectedId].domNodes[0], "rr-ol-selected")).toBe(true);
	});

	it("applyResult writes once and saves the selection", function() {
		var wiki = makeWiki([{title: "T", text: "* a\n** b", tags: "X", custom: "c"}]),
			r = renderOutline(wiki, "T"),
			writes = 0,
			addTiddler = wiki.addTiddler;
		r.widget.select(idOf(r, "** b"));
		wiki.addTiddler = function(t) {
			if(t.fields && t.fields.title === "T") {
				writes++;
			}
			return addTiddler.apply(this, arguments);
		};
		key(r, KEYS.tab, {shift: true});
		expect(writes).toBe(1);
		var t = wiki.getTiddler("T");
		expect(t.fields.text).toBe("* a\n* b");
		expect(t.fields.custom).toBe("c");
		expect(t.fields.tags).toEqual(["X"]);
		expect($tw.utils.isDate(t.fields.modified)).toBe(true);
		expect(wiki.getTiddler(SEL + "T").fields.start).toBe("4");
		r.refresh();
		expect(selectedSource(r)).toBe("* b");
	});

	it("indent carries the subtree, heading indent carries the section", function() {
		var r = renderOutline(makeWiki([{title: "T", text: "* a\n* b\n** b1"}]), "T");
		r.widget.select(idOf(r, "* b"));
		key(r, KEYS.tab);
		expect(r.wiki.getTiddlerText("T")).toBe("* a\n** b\n*** b1");
		var h = renderOutline(makeWiki([{title: "H", text: "! H\n\npara\n\n!! S\n\n! I"}]), "H");
		h.widget.select(0);
		key(h, KEYS.tab);
		expect(h.wiki.getTiddlerText("H")).toBe("!! H\n\npara\n\n!!! S\n\n! I");
		h.refresh();
		expect(selectedSource(h)).toBe("!! H");
	});

	it("edge no-op does not write but keeps the key", function() {
		var wiki = makeWiki([{title: "T", text: "* a\n* b"}]),
			r = renderOutline(wiki, "T"),
			before = wiki.getTiddler("T");
		r.widget.select(idOf(r, "* a"));
		expect(key(r, KEYS.up, {alt: true}).prevented).toBe(true);
		expect(key(r, KEYS.tab).prevented).toBe(true);
		expect(key(r, KEYS.tab, {shift: true}).prevented).toBe(true);
		expect(wiki.getTiddler("T")).toBe(before);
	});

	it("identical result text does not write but the frame follows", function() {
		var wiki = makeWiki([{title: "T", text: "* a\n* a"}]),
			r = renderOutline(wiki, "T"),
			before = wiki.getTiddler("T");
		r.widget.select(2);
		expect(key(r, KEYS.up, {alt: true}).prevented).toBe(true);
		expect(wiki.getTiddler("T")).toBe(before);
		expect(wiki.getTiddler(SEL + "T").fields.start).toBe("0");
		r.refresh();
		expect(selectedUnit(r).kind).toBe("item");
		expect(selectedUnit(r).start).toBe(0);
	});

	it("refuses (no write) an adapter result that changes the units", function() {
		var fmt = require("$:/plugins/rimir/outline/format-wikitext.js"),
			wiki = makeWiki([{title: "T", text: "* a\n* b\npara"}]),
			r = renderOutline(wiki, "T"),
			before = wiki.getTiddler("T");
		r.widget.select(idOf(r, "para"));
		spyOn(fmt, "move").and.returnValue({text: "para\n* a\n* b", select: 0});
		expect(key(r, KEYS.up, {alt: true}).prevented).toBe(true);
		expect(fmt.move).toHaveBeenCalled();
		expect(wiki.getTiddler("T")).toBe(before);
		spyOn(fmt, "indent").and.returnValue({text: "* a\n*** b\npara", select: 4});
		r.widget.select(idOf(r, "* b"));
		expect(key(r, KEYS.tab).prevented).toBe(true);
		expect(wiki.getTiddler("T")).toBe(before);
	});

	it("read-only allows selection only", function() {
		var wiki = makeWiki([{title: "T", text: "* a\n* b"}, {title: "$:/status/IsReadOnly", text: "yes"}]),
			r = renderOutline(wiki, "T"),
			before = wiki.getTiddler("T");
		r.widget.select(idOf(r, "* b"));
		// Tab is still consumed: it must not move the focus while a unit is selected
		expect(key(r, KEYS.tab).prevented).toBe(true);
		key(r, KEYS.up, {alt: true});
		key(r, KEYS.tab, {shift: true});
		expect(wiki.getTiddler("T")).toBe(before);
		key(r, KEYS.up);
		expect(selectedSource(r)).toBe("* a");
		key(r, KEYS.escape);
		expect(r.widget.selectedId).toBe(-1);
	});

	it("stale model does nothing and rebuilds", function() {
		var wiki = makeWiki([{title: "T", text: "* a\n* b"}]),
			r = renderOutline(wiki, "T");
		r.widget.select(idOf(r, "* b"));
		var domNode = r.widget.domNode;
		// Outside change that has not been rendered yet
		wiki.addTiddler({title: "T", text: "* a\n* b\n* c"});
		var changed = wiki.getTiddler("T");
		key(r, KEYS.up, {alt: true});
		expect(wiki.getTiddler("T")).toBe(changed);
		expect(r.widget.model.text).toBe("* a\n* b\n* c");
		expect(r.widget.units.length).toBe(4);
		expect(r.widget.domNode).toBe(domNode);
		expect(selectedSource(r)).toBe("* b");
	});

	it("keys pressed before the refresh after our own write still act (no refresh in between)", function() {
		var wiki = makeWiki([{title: "T", text: "* a\n* b\n* c\n* d"}]),
			r = renderOutline(wiki, "T");
		r.widget.select(idOf(r, "* a"));
		key(r, KEYS.down, {alt: true});
		expect(wiki.getTiddlerText("T")).toBe("* b\n* a\n* c\n* d");
		key(r, KEYS.down, {alt: true});
		expect(wiki.getTiddlerText("T")).toBe("* b\n* c\n* a\n* d");
		// Down right after a write steps from the moved unit in the new text
		key(r, KEYS.down);
		expect(selectedSource(r)).toBe("* d");
		key(r, KEYS.up, {alt: true});
		expect(wiki.getTiddlerText("T")).toBe("* b\n* c\n* d\n* a");
	});

	it("structural keys do nothing while this view has an open editor", function() {
		var wiki = makeWiki([{title: "T", text: "* a\n* b\n* c"}]),
			r = renderOutline(wiki, "T"),
			before = wiki.getTiddler("T");
		r.widget.startEdit(idOf(r, "* b"));
		expect(r.widget.editor).not.toBe(null);
		r.widget.select(idOf(r, "* c"));
		expect(key(r, KEYS.up, {alt: true}).prevented).toBe(true);
		expect(key(r, KEYS.tab).prevented).toBe(true);
		r.widget.select(idOf(r, "* a"));
		expect(key(r, KEYS.down, {alt: true}).prevented).toBe(true);
		expect(wiki.getTiddler("T")).toBe(before);
	});

	it("re-selects by start, else by clamped index", function() {
		var wiki = makeWiki([{title: "T", text: "* a\n* b\n* c"}]),
			r = renderOutline(wiki, "T");
		r.widget.select(idOf(r, "* c"));
		wiki.addTiddler({title: "T", text: "* a"});
		r.refresh();
		expect(selectedSource(r)).toBe("* a");
		wiki.addTiddler({title: "T", text: "para\n\n* x\n* y\n* z"});
		wiki.addTiddler({title: SEL + "T", start: "999", index: "2"});
		r.refresh();
		expect(selectedSource(r)).toBe("* x");
	});

	it("ctrl-shift-enter opens the transcluded tiddler of a transclusion line or of a bullet with a transclusion in the story", function() {
		var r = renderOutline(makeWiki([{title: "T", text: "* a\n* b {{Y}}\n* <$transclude $tiddler=\"Z\"/>\n\n{{X}}"},
				{title: "X", text: "! x"}, {title: "Y", text: "y"}, {title: "Z", text: "z"}]), "T"),
			opened = [];
		r.widget.openTarget = function(title) { opened.push(title); };
		r.widget.select(idOf(r, "* a"));
		expect(r.widget.openTransclusion()).toBe(false);
		["{{X}}", "* b {{Y}}", "* <$transclude $tiddler=\"Z\"/>"].forEach(function(src) {
			r.widget.select(idOf(r, src));
			expect(key(r, KEYS.enter, {shift: true, ctrl: true}).prevented).toBe(true);
		});
		expect(opened).toEqual(["X", "Y", "Z"]);
		// Plain Enter does not open it
		r.widget.select(idOf(r, "{{X}}"));
		key(r, KEYS.enter);
		expect(opened).toEqual(["X", "Y", "Z"]);
	});

	it("ignores keys from elements inside the container", function() {
		var r = renderOutline(makeWiki([{title: "T", text: "* a\n* b"}]), "T");
		r.widget.select(1);
		var input = $tw.fakeDocument.createElement("input");
		expect(key(r, KEYS.down, {target: input}).prevented).toBe(false);
		expect(r.widget.selectedId).toBe(1);
	});

	describe("range", function() {
		function sources(r) {
			var m = r.widget.model;
			return r.widget.rangeIds().map(function(id) { return m.text.substring(m.units[id].start, m.units[id].end); });
		}
		function framed(r) {
			return r.widget.units.filter(function(e) {
				return e.domNodes.length && hasClass(e.domNodes[0], "rr-ol-selected");
			}).length;
		}

		it("carriedIds: what goes along with the selection (a heading's section, sub-items), nothing for a plain block", function() {
			function carried(r) {
				var m = r.widget.model;
				return r.widget.carriedIds().filter(function(id) { return m.units[id].kind !== "list"; })
					.map(function(id) { return m.text.substring(m.units[id].start, m.units[id].end); });
			}
			var r = renderOutline(makeWiki([{title: "T", text: "! H\n\nx\n\n* a\n** a1\n* b\n\n! I\n\nz\n\n! J"}]), "T");
			r.widget.select(idOf(r, "x"));
			expect(r.widget.carriedIds()).toEqual([]);
			r.widget.select(idOf(r, "! H"));
			expect(carried(r)).toEqual(["x", "* a", "** a1", "* b"]);
			// A range of headings: both sections, the selected heading in between not among them
			key(r, KEYS.down, {shift: true});
			expect(carried(r)).toEqual(["x", "* a", "** a1", "* b", "z"]);
			r.widget.select(idOf(r, "* a"));
			expect(carried(r)).toEqual(["** a1"]);
			// Not the list the item belongs to (it starts where its first item starts): only the sub-list goes along
			var m = r.widget.model,
				item = m.units[idOf(r, "* a")];
			r.widget.carriedIds().forEach(function(id) {
				expect(m.units[id].start >= item.start && m.units[id].subtreeEnd <= item.subtreeEnd).toBe(true);
			});
			r.widget.select(idOf(r, "! J"));
			expect(r.widget.carriedIds()).toEqual([]);
		});

		it("shift-down/up extend the selection over siblings and stop at the last one", function() {
			var r = renderOutline(makeWiki([{title: "T", text: "a\n\nb\n\nc"}]), "T");
			r.widget.select(idOf(r, "a"));
			expect(key(r, KEYS.down, {shift: true}).prevented).toBe(true);
			key(r, KEYS.down, {shift: true});
			expect(sources(r)).toEqual(["a", "b", "c"]);
			expect(framed(r)).toBe(3);
			key(r, KEYS.down, {shift: true});
			expect(sources(r)).toEqual(["a", "b", "c"]);
			key(r, KEYS.up, {shift: true});
			expect(sources(r)).toEqual(["a", "b"]);
			expect(selectedSource(r)).toBe("b");
		});

		it("on items it goes to the next sibling item, past sub-items", function() {
			var r = renderOutline(makeWiki([{title: "T", text: "* a\n** a1\n* b"}]), "T");
			r.widget.select(idOf(r, "* a"));
			key(r, KEYS.down, {shift: true});
			expect(sources(r)).toEqual(["* a", "* b"]);
		});

		it("stops at the end of a section", function() {
			var r = renderOutline(makeWiki([{title: "T", text: "! H\n\nx\n\ny\n\n! I\n\nz"}]), "T");
			r.widget.select(idOf(r, "x"));
			key(r, KEYS.down, {shift: true});
			key(r, KEYS.down, {shift: true});
			expect(sources(r)).toEqual(["x", "y"]);
		});

		it("shift-click selects the range to a sibling; a non-sibling is selected alone", function() {
			var r = renderOutline(makeWiki([{title: "T", text: "* a\n** a1\n* b\n* c"}]), "T"),
				click = function(id, shift) {
					r.widget.handleClick({target: r.widget.units[id].domNodes[0], shiftKey: !!shift, ctrlKey: false, metaKey: false,
						preventDefault: function() {}, stopPropagation: function() {}});
				};
			r.widget.select(idOf(r, "* a"));
			click(idOf(r, "* c"), true);
			expect(sources(r)).toEqual(["* a", "* b", "* c"]);
			click(idOf(r, "** a1"), true);
			expect(sources(r)).toEqual(["** a1"]);
		});

		it("escape and up/down collapse the range", function() {
			var r = renderOutline(makeWiki([{title: "T", text: "a\n\nb\n\nc"}]), "T");
			r.widget.select(idOf(r, "a"));
			key(r, KEYS.down, {shift: true});
			key(r, KEYS.escape);
			expect(sources(r)).toEqual(["b"]);
			expect(framed(r)).toBe(1);
			r.widget.select(idOf(r, "a"));
			key(r, KEYS.down, {shift: true});
			key(r, KEYS.down);
			expect(sources(r)).toEqual(["c"]);
		});

		function rangeOf(r, from, to) {
			r.widget.select(idOf(r, from));
			r.widget.selectRange(idOf(r, from), idOf(r, to));
		}

		it("alt-up/down move the whole range, one undo step", function() {
			var wiki = makeWiki([{title: "T", text: "a\n\nb\n\nc\n\nd"}]),
				r = renderOutline(wiki, "T");
			rangeOf(r, "b", "c");
			key(r, KEYS.up, {alt: true});
			expect(wiki.getTiddlerText("T")).toBe("b\n\nc\n\na\n\nd");
			r.refresh();
			expect(sources(r)).toEqual(["b", "c"]);
			key(r, KEYS.down, {alt: true});
			key(r, KEYS.down, {alt: true});
			expect(wiki.getTiddlerText("T")).toBe("a\n\nd\n\nb\n\nc");
			r.refresh();
			r.widget.undoStep(true);
			expect(wiki.getTiddlerText("T")).toBe("a\n\nb\n\nc\n\nd");
		});

		it("tab/shift-tab indent the whole range; refused as a whole when one unit cannot", function() {
			var wiki = makeWiki([{title: "T", text: "* a\n* b\n* c"}]),
				r = renderOutline(wiki, "T");
			rangeOf(r, "* b", "* c");
			key(r, KEYS.tab);
			expect(wiki.getTiddlerText("T")).toBe("* a\n** b\n** c");
			r.refresh();
			key(r, KEYS.tab, {shift: true});
			expect(wiki.getTiddlerText("T")).toBe("* a\n* b\n* c");
			r.refresh();
			rangeOf(r, "* a", "* b");
			expect(key(r, KEYS.tab).prevented).toBe(true);
			expect(wiki.getTiddlerText("T")).toBe("* a\n* b\n* c");
		});

		it("a range with the first block of a section moves up over the heading line together", function() {
			var wiki = makeWiki([{title: "T", text: "p\n\n! H\n\nx\n\ny\n\nz"}]),
				r = renderOutline(wiki, "T");
			rangeOf(r, "x", "y");
			key(r, KEYS.up, {alt: true});
			expect(wiki.getTiddlerText("T")).toBe("p\n\nx\n\ny\n\n! H\n\nz");
		});

		it("a move that would change the order of the range is refused", function() {
			var wiki = makeWiki([{title: "T", text: "Intro\n\n! A\n\na\n\n! B\n\nb"}]),
				r = renderOutline(wiki, "T");
			rangeOf(r, "! A", "! B");
			expect(key(r, KEYS.up, {alt: true}).prevented).toBe(true);
			expect(wiki.getTiddlerText("T")).toBe("Intro\n\n! A\n\na\n\n! B\n\nb");
		});

		it("single-unit operations act on the range's moving end", function() {
			var wiki = makeWiki([{title: "T", text: "a\n\nb"}]),
				r = renderOutline(wiki, "T");
			rangeOf(r, "a", "b");
			r.widget.operate("convert", "heading1");
			expect(wiki.getTiddlerText("T")).toBe("a\n\n! b");
		});

		it("delete asks once and removes the whole range with its subtrees", function() {
			var wiki = makeWiki([{title: "T", text: "* a\n** a1\n* b\n* c"}]),
				r = renderOutline(wiki, "T");
			rangeOf(r, "* a", "* b");
			key(r, KEYS.del);
			expect(r.widget.menu.entries[0].action).toBe("delete");
			r.widget.runMenuEntry(0);
			expect(wiki.getTiddlerText("T")).toBe("* c");
		});

		it("a range of all items of a list deletes the list", function() {
			var wiki = makeWiki([{title: "T", text: "p\n\n* a\n* b\n\nq"}]),
				r = renderOutline(wiki, "T");
			rangeOf(r, "* a", "* b");
			r.widget.operate("deleteUnit");
			expect(wiki.getTiddlerText("T")).toBe("p\n\nq");
		});

		it("a range of all children of an HTML container deletes the container; of all blocks of a section, not the heading", function() {
			var wiki = makeWiki([{title: "T", text: "p\n\n<div>\n\na\n\nb\n\n</div>\n\nq"}]),
				r = renderOutline(wiki, "T");
			rangeOf(r, "a", "b");
			r.widget.operate("deleteUnit");
			expect(wiki.getTiddlerText("T")).toBe("p\n\nq");
			var wiki2 = makeWiki([{title: "T", text: "! H\n\nx\n\ny\n\n! I"}]),
				r2 = renderOutline(wiki2, "T");
			rangeOf(r2, "x", "y");
			r2.widget.operate("deleteUnit");
			expect(wiki2.getTiddlerText("T")).toBe("! H\n\n! I");
		});

		it("a move that would split the range is refused", function() {
			var start = "x\n\n! H\n\nh\n\n! I\n\ni",
				wiki = makeWiki([{title: "T", text: start}]),
				r = renderOutline(wiki, "T");
			rangeOf(r, "x", "! H");
			expect(key(r, KEYS.down, {alt: true}).prevented).toBe(true);
			expect(wiki.getTiddlerText("T")).toBe(start);
		});

		function clipEvent(data) {
			return {clipboardData: {setData: function(type, value) { data[type] = value; }, getData: function(type) { return data[type] || ""; }},
				defaultPrevented: false, preventDefault: function() { this.defaultPrevented = true; }, stopPropagation: function() {}};
		}
		function focused(r, fn) {
			var before = $tw.fakeDocument.activeElement;
			$tw.fakeDocument.activeElement = r.widget.domNode;
			r.widget.clipHtml = function() { return ""; };
			try { fn(); } finally { $tw.fakeDocument.activeElement = before; }
		}

		// md-bridge is optional: its tests run only where it is loaded
		var itMd = require("$:/plugins/rimir/outline/outline-clipboard.js").mdBridge() ? it : xit;

		itMd("with md-bridge, copy puts markdown as the plain text (the setting brings wikitext back)", function() {
			var wiki = makeWiki([{title: "T", text: "* a\n** a1\n* b"}]),
				r = renderOutline(wiki, "T"),
				data = {};
			r.widget.select(idOf(r, "* a"));
			focused(r, function() { r.widget.handleCopy(clipEvent(data)); });
			expect(data["text/plain"]).toBe("- a\n  - a1");
			expect(JSON.parse(data["application/x-rimir-outline"]).source).toBe("* a\n** a1");
			wiki.addTiddler({title: "$:/config/rimir/outline/plain-copy", text: "wikitext"});
			data = {};
			focused(r, function() { r.widget.handleCopy(clipEvent(data)); });
			expect(data["text/plain"]).toBe("* a\n** a1");
		});

		itMd("ctrl-shift-v pastes the plain text as markdown, also when the outline's own clip is there", function() {
			var wiki = makeWiki([{title: "T", text: "a\n\nb"}]),
				r = renderOutline(wiki, "T"),
				own = JSON.stringify({kind: "block", source: "x"});
			r.widget.select(idOf(r, "a"));
			// The keydown is left to the browser (it fires the paste event)
			expect(key(r, 86, {ctrl: true, shift: true}).prevented).toBe(false);
			focused(r, function() { r.widget.handlePaste(clipEvent({"application/x-rimir-outline": own, "text/plain": "- **x**"})); });
			expect(wiki.getTiddlerText("T")).toBe("a\n\n* ''x''\n\nb");
			// A plain Ctrl-V: the outline's own clip as before
			r.refresh();
			r.widget.select(idOf(r, "b"));
			focused(r, function() { r.widget.handlePaste(clipEvent({"application/x-rimir-outline": own, "text/plain": "- **x**"})); });
			expect(wiki.getTiddlerText("T")).toBe("a\n\n* ''x''\n\nb\n\nx");
		});

		function withClipboard(r, text) {
			var doc = Object.create(r.widget.document);
			doc.defaultView = {navigator: {clipboard: {readText: function() { return Promise.resolve(text); }}}};
			r.widget.document = doc;
		}

		itMd("ctrl-shift-v without a paste event from the browser (Firefox): the outline reads the clipboard itself", function(done) {
			var wiki = makeWiki([{title: "T", text: "a\n\nb"}]),
				r = renderOutline(wiki, "T");
			withClipboard(r, "- **x**");
			r.widget.select(idOf(r, "a"));
			key(r, 86, {ctrl: true, shift: true});
			setTimeout(function() {
				expect(wiki.getTiddlerText("T")).toBe("a\n\n* ''x''\n\nb");
				done();
			}, 400);
		});

		itMd("ctrl-shift-v with the browser's paste event (Chrome): pasted once, not again by the fallback", function(done) {
			var wiki = makeWiki([{title: "T", text: "a\n\nb"}]),
				r = renderOutline(wiki, "T");
			withClipboard(r, "- **x**");
			r.widget.select(idOf(r, "a"));
			key(r, 86, {ctrl: true, shift: true});
			focused(r, function() { r.widget.handlePaste(clipEvent({"text/plain": "- **x**"})); });
			setTimeout(function() {
				expect(wiki.getTiddlerText("T")).toBe("a\n\n* ''x''\n\nb");
				done();
			}, 400);
		});

		itMd("ctrl-shift-v: the browser's paste goes to a hidden field (no Firefox prompt); converted once, focus back", function(done) {
			var wiki = makeWiki([{title: "T", text: "a\n\nb"}]),
				r = renderOutline(wiki, "T");
			withClipboard(r, "- **x**");
			r.widget.select(idOf(r, "a"));
			key(r, 86, {ctrl: true, shift: true});
			var ev = clipEvent({"text/plain": "- **x**"});
			r.widget.catchPaste(ev);
			expect(ev.defaultPrevented).toBe(true);
			expect(r.widget.pasteCatcher).toBe(null);
			expect(wiki.getTiddlerText("T")).toBe("a\n\n* ''x''\n\nb");
			setTimeout(function() {
				// The fallback did not paste again
				expect(wiki.getTiddlerText("T")).toBe("a\n\n* ''x''\n\nb");
				done();
			}, 400);
		});

		it("copy flashes every unit of the range", function() {
			var r = renderOutline(makeWiki([{title: "T", text: "a\n\nb\n\nc"}]), "T");
			rangeOf(r, "a", "b");
			focused(r, function() { r.widget.handleCopy(clipEvent({})); });
			var flashed = r.widget.units.filter(function(e) { return e.domNodes.length && hasClass(e.domNodes[0], "rr-ol-copied"); })
				.map(function(e) { return e.unit.id; });
			expect(flashed).toEqual([idOf(r, "a"), idOf(r, "b")]);
		});

		it("paste goes after the range's last unit, whichever end moves", function() {
			var wiki = makeWiki([{title: "T", text: "a\n\nb\n\nc"}]),
				r = renderOutline(wiki, "T");
			r.widget.select(idOf(r, "b"));
			r.widget.selectRange(idOf(r, "b"), idOf(r, "a"));
			expect(r.widget.selectedId).toBe(idOf(r, "a"));
			focused(r, function() { r.widget.handlePaste(clipEvent({"text/plain": "new"})); });
			expect(wiki.getTiddlerText("T")).toBe("a\n\nb\n\nnew\n\nc");
		});

		it("undo and redo bring the range back", function() {
			var wiki = makeWiki([{title: "T", text: "a\n\nb\n\nc\n\nd"}]),
				r = renderOutline(wiki, "T");
			rangeOf(r, "b", "c");
			key(r, KEYS.down, {alt: true});
			r.refresh();
			r.widget.undoStep(true);
			r.refresh();
			expect(wiki.getTiddlerText("T")).toBe("a\n\nb\n\nc\n\nd");
			expect(sources(r)).toEqual(["b", "c"]);
			r.widget.undoStep(false);
			r.refresh();
			expect(sources(r)).toEqual(["b", "c"]);
		});

		it("copy takes the whole span as one clip", function() {
			var r = renderOutline(makeWiki([{title: "T", text: "* a\n** a1\n* b\n* c"}]), "T");
			rangeOf(r, "* a", "* b");
			expect(r.widget.selectedClip()).toEqual({kind: "items", source: "* a\n** a1\n* b"});
			rangeOf(r, "* b", "* c");
			r.widget.select(idOf(r, "* b"));
			expect(r.widget.selectedClip().source).toBe("* b");
		});

		it("survives a re-render; a range whose ends are no siblings any more collapses", function() {
			var wiki = makeWiki([{title: "T", text: "a\n\nb\n\nc"}]),
				r = renderOutline(wiki, "T");
			r.widget.select(idOf(r, "a"));
			key(r, KEYS.down, {shift: true});
			r.widget.mapUnits();
			expect(sources(r)).toEqual(["a", "b"]);
			wiki.addTiddler({title: "T", text: "* a\n** x\n\nb\n\nc"});
			wiki.addTiddler(new $tw.Tiddler(wiki.getTiddler(SEL + "T"), {"anchor-start": "4", "anchor-kind": "item"}));
			r.refresh();
			expect(r.widget.rangeIds().length).toBe(1);
		});
	});
});
