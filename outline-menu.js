/*\
title: $:/plugins/rimir/outline/outline-menu.js
type: application/javascript
module-type: library

Menus of the $outline widget at the selected unit: the block menu (outline-menu key, default Alt-Enter) and the
delete confirmation (outline-delete key, default Delete), both in selection mode; the block menu also from the editor.
install(proto) adds these methods to the widget prototype:

  openMenu(opts)        - open the block menu at the selected unit; false when nothing is selected. opts.convertOnly:
                          only the "Turn into" entries (from the editor, after its save; false when there are none),
                          and the editor opens again afterwards, also on Escape, the caret at opts.caret
  deleteSelected()      - delete the selected unit, after the confirmation menu (see below)
  retypeMenu()          - the type menu of a new, empty editor field (Alt-Enter in it), below the field, which stays open
  showMenu(id, entries) - show a menu of entries at unit id
  menuAnchor()          - the element the menu hangs below
  closeMenu()           - remove it
  handleMenuKeydown(e)  - Up/Down/Home/End move, Left/Right jump to the previous/next group, Enter runs, Escape closes;
                          true when consumed

Block menu entries, in three groups: "Insert after" and "Insert before" (a new block of a type, edited at once; not
for single list items) and "Turn into" (the adapter's convertTypes for the unit). In a tiddler without units the menu
only inserts (at the end of the text). On a transclusion the first entry edits the line itself.
Delete confirmation: "Yes" (with the count of what goes along), on a heading with a section also "Just the heading",
and "Cancel". Childless list items are deleted without asking when $:/config/rimir/outline/quick-delete-items is yes.
Labels are the tiddlers $:/plugins/rimir/outline/language/block/<key>.

\*/
"use strict";

var dom = require("$:/plugins/rimir/outline/dom-utils.js"),
	blockTypes = require("$:/plugins/rimir/outline/block-types.js");

var LABEL_PREFIX = "$:/plugins/rimir/outline/language/block/",
	KEY = {up: 38, down: 40, left: 37, right: 39, home: 36, end: 35, enter: 13, escape: 27},
	QUICK_DELETE = "$:/config/rimir/outline/quick-delete-items",
	EXTERNALIZE_AS = "$:/tags/rimir/outline/ExternalizeAs";

var methods = {};

// Block menu entries for unit `id` (-1: a tiddler without units): [{group, action: "insert"|"convert"|"edit", type, where}]
// Insert and convert entries are labelled with the type's caption (block type tiddlers, see block-types.js)
methods.menuEntries = function(id) {
	var self = this,
		adapter = this.getAdapter(),
		types = blockTypes.getBlockTypes(this.wiki),
		captions = {},
		entries = [];
	if(!adapter) {
		return entries;
	}
	types.forEach(function(t) { captions[t.name] = t.caption; });
	var blockTypesHere = types.filter(function(t) { return t.contexts.indexOf("block") !== -1; });
	if(id === -1) {
		return blockTypesHere.map(function(t) {
			return {group: "group-insert", action: "insert", type: t.name, text: t.caption, where: "end"};
		});
	}
	var unit = this.units[id].unit;
	this.diagramTargets(id).forEach(function(d) {
		entries.push({group: "", action: "edit-target", title: d.title, text: self.label("edit-target").replace("$title$", d.title)});
	});
	if(unit.kind === "item") {
		entries = entries.concat(this.addEntries());
	}
	["after", "before"].forEach(function(where) {
		blockTypesHere.forEach(function(t) {
			entries.push({group: where === "after" ? "group-insert" : "group-insert-before", action: "insert", type: t.name,
				text: t.caption, where: where});
		});
	});
	adapter.convertTypes(this.model, id, types).forEach(function(type) {
		entries.push({group: "group-convert", action: "convert", type: type, text: captions[type]});
	});
	// Last: Alt-Enter, Enter keeps inserting a paragraph
	if(adapter.canExternalize && adapter.canExternalize(this.model, this.rangeIds())) {
		entries.push({group: "group-more", action: "externalize", text: this.label("externalize")});
		entries = entries.concat(this.externalizeAsEntries());
	}
	if(this.rangeIds().length === 1 && this.inlineTarget(id) && adapter.inline(this.model.text, this.model, id,
		this.wiki.getTiddlerText(this.inlineTarget(id), ""))) {
		entries.push({group: "group-more", action: "inline", text: this.label("inline")});
	}
	return entries;
};

/*
"Externalize as …" entries: one per value of the `entries` filter of each tiddler tagged
$:/tags/rimir/outline/ExternalizeAs (in tag order), labelled by its `caption` (wikitext, rendered as plain text), left
out where its optional `applies` filter is empty; both see <<entry>> and <<host>>.
*/
methods.externalizeAsEntries = function() {
	var self = this,
		wiki = this.wiki,
		out = [];
	wiki.filterTiddlers("[all[shadows+tiddlers]tag[" + EXTERNALIZE_AS + "]!has[draft.of]]").forEach(function(title) {
		var fields = wiki.getTiddler(title).fields;
		wiki.filterTiddlers(fields.entries || "", self).forEach(function(value) {
			var vars = {entry: value, host: self.tiddlerTitle};
			if(fields.applies && !wiki.filterTiddlers(fields.applies, self.makeFakeWidgetWithVariables(vars)).length) {
				return;
			}
			out.push({group: "group-more", action: "externalize-as", contributor: title, entry: value,
				text: wiki.renderText("text/plain", "text/vnd.tiddlywiki", fields.caption || value, {variables: vars}).trim()});
		});
	});
	return out;
};

// "Add to this item" entries: the types with the item context (a diagram tiddler or a template, see startTargetEdit)
methods.addEntries = function() {
	return blockTypes.getBlockTypes(this.wiki).filter(function(t) {
		return t.contexts.indexOf("item") !== -1 && t.inline;
	}).map(function(t) {
		return {group: "group-add", action: "add", type: t.name, text: t.caption};
	});
};

methods.label = function(key) {
	return this.wiki.getTiddlerText(LABEL_PREFIX + key, key);
};

methods.openMenu = function(opts) {
	var id = this.selectedId;
	this.closeMenu();
	if(opts && opts.convertOnly) {
		var entries = id === -1 || this.editor ? [] : this.menuEntries(id).filter(function(entry) {
			return entry.action === "convert";
		});
		this.showMenu(id, entries);
		if(this.menu) {
			this.menu.reedit = {caret: opts.caret};
		}
		return !!this.menu;
	}
	if(id === -1 && !this.editor && !this.isReadOnly() && !this.hasSelectable()) {
		this.showMenu(-1, this.menuEntries(-1));
		return true;
	}
	if(id === -1 || this.editor || this.isReadOnly() || !this.ensureCurrent()) {
		return id !== -1;
	}
	this.showMenu(this.selectedId, this.menuEntries(this.selectedId));
	return true;
};

/*
The type menu of a new, still empty editor (Alt-Enter in it): every block type, below the field. The field stays open
and keeps the keyboard focus; its keys drive the menu (handleEditorKeydown). A picked type closes the field (nothing
was written) and opens it again for that type at the same place; Escape closes only the menu.
*/
methods.retypeMenu = function() {
	var ed = this.editor,
		retype = {id: ed.id, where: ed.where, blockType: ed.blockType, depth: ed.depth},
		onItem = ed.id !== -1 && this.units[ed.id] && this.units[ed.id].unit.kind === "item" && ed.where !== "end";
	this.closeMenu();
	this.showMenu(retype.id, blockTypes.getBlockTypes(this.wiki).filter(function(t) {
		return t.contexts.indexOf("block") !== -1;
	}).map(function(t) {
		return {group: "", action: "retype", type: t.name, text: t.caption};
	}).concat(onItem ? this.addEntries() : []));
	if(this.menu) {
		this.menu.retype = retype;
		this.positionMenu();
	}
	return !!this.menu;
};

methods.deleteSelected = function() {
	var id = this.selectedId,
		adapter = this.getAdapter();
	this.closeMenu();
	if(id === -1 || this.editor || this.isReadOnly() || !adapter || !this.ensureCurrent()) {
		return id !== -1;
	}
	id = this.selectedId;
	var unit = this.units[id].unit,
		count = adapter.deleteCount(this.model, id),
		yes = {group: "group-delete", action: "delete"},
		ids = this.rangeIds();
	// A range: one question for all of it (its units and everything below them)
	if(ids.length > 1) {
		var all = ids.length, model = this.model;
		ids.forEach(function(i) { all += adapter.deleteCount(model, i); });
		yes.text = this.countLabel("delete-range", "blocks", all);
		this.showMenu(id, [yes, {group: "group-delete", action: "cancel", type: "cancel"}]);
		return true;
	}
	if(unit.kind === "item" && !unit.children.length && this.wiki.getTiddlerText(QUICK_DELETE) === "yes") {
		this.operate("deleteUnit");
		return true;
	}
	if(count && unit.kind === "heading") {
		yes.text = this.countLabel("delete-heading", "blocks", count);
	} else if(count && unit.kind === "list") {
		yes.text = this.countLabel("delete-list", "items", count);
	} else if(count && unit.kind === "item" && unit.children.length) {
		yes.text = this.countLabel("delete-children", "sub-items", count);
	} else if(count && unit.kind === "container") {
		yes.text = this.countLabel("delete-container", "blocks", count);
	} else {
		yes.type = "delete";
	}
	var entries = [yes];
	if(count && unit.kind === "heading") {
		entries.push({group: "group-delete", action: "delete", arg: "own", type: "delete-own"});
	}
	entries.push({group: "group-delete", action: "cancel", type: "cancel"});
	this.showMenu(id, entries);
	return true;
};

// Label `key` with $counted$ replaced by "<count> <noun>" (language count-<noun> / count-<noun>-one)
methods.countLabel = function(key, noun, count) {
	var counted = this.label("count-" + noun + (count === 1 ? "-one" : "")).replace("$count$", String(count));
	return this.label(key).replace("$counted$", counted);
};

// Show `entries` ({group, action, type or text, arg}) as a menu below unit `id`; the first entry is active
methods.showMenu = function(id, entries) {
	this.closeMenu();
	var doc = this.document,
		self = this;
	if(!entries.length) {
		return;
	}
	var node = doc.createElement("div"),
		group = null;
	node.className = "rr-ol-menu";
	entries.forEach(function(entry, index) {
		if(entry.group && entry.group !== group) {
			var head = doc.createElement("div");
			head.className = "rr-ol-menu-group";
			head.appendChild(doc.createTextNode(self.label(entry.group)));
			node.appendChild(head);
			// The first entry of a group knows its name, shown along with it (setMenuActive)
			entry.head = head;
		}
		group = entry.group;
		var item = doc.createElement("div");
		item.className = "rr-ol-menu-item";
		item.setAttribute("data-ol-menu-index", String(index));
		item.appendChild(doc.createTextNode(entry.text || self.label(entry.type)));
		entry.node = item;
		node.appendChild(item);
	});
	// Mouse: a click runs the entry; mousedown is cancelled so the outline keeps the focus
	node.addEventListener("mousedown", function(event) {
		event.preventDefault();
	}, false);
	node.addEventListener("click", function(event) {
		event.preventDefault();
		event.stopPropagation();
		for(var m = event.target; m && m !== node; m = m.parentNode) {
			if(m.getAttribute && m.getAttribute("data-ol-menu-index") !== null) {
				self.runMenuEntry(parseInt(m.getAttribute("data-ol-menu-index"), 10));
				return;
			}
		}
	}, false);
	this.menu = {id: id, entries: entries, node: node, active: 0};
	this.domNode.appendChild(node);
	this.positionMenu();
	this.setMenuActive(0);
};

// Below the selected unit's first shown DOM node (dom.firstShown), inside the (position: relative) outline container
methods.positionMenu = function() {
	var menu = this.menu,
		anchor = this.menuAnchor();
	if(!anchor || !anchor.getBoundingClientRect || !this.domNode.getBoundingClientRect) {
		return;
	}
	var a = anchor.getBoundingClientRect(),
		root = this.domNode.getBoundingClientRect();
	menu.node.style.left = Math.max(0, a.left - root.left) + "px";
	menu.node.style.top = (a.bottom - root.top + 2) + "px";
};

// What the menu hangs below: the field of the type menu (re-created by a re-render, so looked up each time), the empty
// hint, else the unit's first shown node
methods.menuAnchor = function() {
	var menu = this.menu;
	if(menu.retype && this.editor && this.editor.host) {
		return this.editor.host;
	}
	return menu.id === -1 ? this.emptyHint : dom.firstShown(this.units[menu.id].domNodes);
};

methods.setMenuActive = function(index) {
	var menu = this.menu;
	menu.active = Math.max(0, Math.min(menu.entries.length - 1, index));
	menu.entries.forEach(function(entry, i) {
		dom.setClass(entry.node, "rr-ol-menu-active", i === menu.active);
	});
	// The first entry of a group brings the group's name into view too (it sits above, out of view after a jump up)
	var entry = menu.entries[menu.active];
	if(entry.head) {
		dom.scrollIntoView(entry.head);
	}
	dom.scrollIntoView(entry.node);
};

methods.closeMenu = function() {
	if(this.menu) {
		if(this.menu.node.parentNode) {
			this.menu.node.parentNode.removeChild(this.menu.node);
		}
		this.menu = null;
	}
};

methods.runMenuEntry = function(index) {
	var menu = this.menu,
		entry = menu && menu.entries[index];
	if(!entry) {
		return;
	}
	var id = menu.id,
		reedit = menu.reedit;
	this.closeMenu();
	if(menu.retype) {
		// The empty field of the type menu: nothing was written
		this.closeEditor(true);
	}
	if(id !== -1 && id !== this.selectedId) {
		this.select(id);
	}
	dom.focus(this.domNode);
	if(entry.action === "externalize") {
		this.externalizeSelected();
	} else if(entry.action === "externalize-as") {
		this.externalizeAs(entry.contributor, entry.entry);
	} else if(entry.action === "inline") {
		this.inlineSelected(entry.arg);
	} else if(entry.action === "add") {
		this.startTargetEdit(id, {isNew: true, typeName: entry.type});
	} else if(entry.action === "edit-target") {
		this.openOverlay(id, entry.title);
	} else if(menu.retype) {
		this.startEdit(menu.retype.id, {isNew: true, blockType: entry.type, where: menu.retype.where, depth: menu.retype.depth});
	} else if(reedit) {
		this.operate("convert", entry.type);
		this.editAgain(reedit.caret);
	} else if(entry.action === "cancel") {
		return;
	} else if(entry.action === "delete") {
		this.operate("deleteUnit", entry.arg);
	} else if(entry.action === "insert") {
		this.startEdit(id, {isNew: true, blockType: entry.type, where: entry.where});
	} else {
		this.operate("convert", entry.type);
	}
};

/*
Left / Right: the first entry of the previous / next group; at the first / last group it stays. A menu without groups
does not take the keys (in the editor's type menu they move the caret).
*/
methods.jumpMenuGroup = function(dir) {
	var entries = this.menu.entries,
		starts = [];
	entries.forEach(function(entry, i) {
		if(i === 0 || entry.group !== entries[i - 1].group) {
			starts.push(i);
		}
	});
	if(starts.length < 2) {
		return false;
	}
	var current = 0;
	while(current + 1 < starts.length && starts[current + 1] <= this.menu.active) {
		current++;
	}
	this.setMenuActive(starts[Math.max(0, Math.min(starts.length - 1, current + dir))]);
	return true;
};

methods.handleMenuKeydown = function(event) {
	var menu = this.menu;
	if(!menu || event.ctrlKey || event.altKey || event.metaKey) {
		return false;
	}
	switch(event.keyCode) {
		case KEY.up: this.setMenuActive(menu.active - 1); return true;
		case KEY.down: this.setMenuActive(menu.active + 1); return true;
		case KEY.left: return this.jumpMenuGroup(-1);
		case KEY.right: return this.jumpMenuGroup(1);
		case KEY.home: this.setMenuActive(0); return true;
		case KEY.end: this.setMenuActive(menu.entries.length - 1); return true;
		case KEY.enter: this.runMenuEntry(menu.active); return true;
		case KEY.escape:
			var reedit = menu.reedit,
				retype = menu.retype;
			this.closeMenu();
			if(retype) {
				// The field is still open: it keeps the focus
				this.focusEditor();
			} else if(reedit) {
				this.editAgain(reedit.caret);
			}
			return true;
	}
	return false;
};

exports.install = function(proto) {
	$tw.utils.each(methods, function(fn, name) {
		proto[name] = fn;
	});
};
