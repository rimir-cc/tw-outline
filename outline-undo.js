/*\
title: $:/plugins/rimir/outline/outline-undo.js
type: application/javascript
module-type: library

Undo and redo of the outline's own writes. install(proto) adds these methods to the widget prototype.

Every text write of the outline (writeText: operations, edits, deletes, merges, splits) records {before, after, sel}:
the text before and after it and the selection before it. The history of a tiddler lives in the temp tiddler
$:/temp/rimir/outline/undo/<title> (JSON {undo: [...], redo: [...]}) for the running session only. It keeps the last
$:/config/rimir/outline/undo-depth steps (default 20). A new write empties the redo list.

Undo writes `before` back, redo writes `after` again, each only while the tiddler still has the text the step left
(after resp. before). Any other text means it changed outside the outline: the history no longer fits and is
dropped, nothing is written.

A step can also make or delete other tiddlers (Externalize makes a part, Inline deletes it): `others`
[{title, before, after}], each the tiddler's fields as strings before and after the step, or null when it did not
exist. Undo puts `before` back and redo `after`, each only while that tiddler is still as the step left it (same text,
or still missing); one changed since stays as it is.

undoGroup(fn) runs fn so that all its writes form one step (a split saves the edited item and then adds the new one).

\*/
"use strict";

var UNDO_PREFIX = "$:/temp/rimir/outline/undo/",
	DEPTH = "$:/config/rimir/outline/undo-depth",
	DEFAULT_DEPTH = 20;

var methods = {};

methods.undoTitle = function() {
	return UNDO_PREFIX + this.tiddlerTitle;
};

methods.readUndo = function() {
	var state = null;
	try {
		state = JSON.parse(this.wiki.getTiddlerText(this.undoTitle(), "null"));
	} catch(e) {
		state = null;
	}
	if(!state || !$tw.utils.isArray(state.undo) || !$tw.utils.isArray(state.redo)) {
		state = {undo: [], redo: []};
	}
	return state;
};

methods.writeUndo = function(state) {
	this.wiki.addTiddler(new $tw.Tiddler({
		title: this.undoTitle(),
		type: "application/json",
		text: JSON.stringify(state)
	}));
};

// The saved selection {start, index, kind, anchor} (anchor: a range's other end {start, kind}, or null), or null
methods.selectionSnapshot = function() {
	var state = this.wiki.getTiddler(this.selectionTitle()),
		f = state ? state.fields : null;
	return f ? {start: f.start, index: f.index, kind: f.kind || "",
		anchor: f["anchor-start"] !== undefined ? {start: f["anchor-start"], kind: f["anchor-kind"] || ""} : null} : null;
};

methods.applySnapshot = function(sel) {
	if(sel) {
		this.saveSelection(sel.start, sel.index, sel.kind, sel.anchor);
	} else if(this.wiki.tiddlerExists(this.selectionTitle())) {
		this.wiki.deleteTiddler(this.selectionTitle());
	}
};

// The fields of tiddler `title` as strings (for an undo step's `others`), or null when it does not exist
methods.tiddlerSnapshot = function(title) {
	var tiddler = this.wiki.getTiddler(title);
	return tiddler ? tiddler.getFieldStrings() : null;
};

// Record a write of the outline (called by writeText before the write); `others`: see above
methods.recordWrite = function(before, after, others) {
	if(before === after) {
		return;
	}
	others = others || [];
	var state = this.readUndo(),
		top = state.undo[state.undo.length - 1],
		group = this.undoGroupState;
	if(group && group.started && top && top.after === before) {
		top.after = after;
		top.others = (top.others || []).concat(others);
	} else {
		state.undo.push({before: before, after: after, sel: this.selectionSnapshot(), others: others});
		var depth = parseInt(this.wiki.getTiddlerText(DEPTH, ""), 10);
		depth = isNaN(depth) || depth < 1 ? DEFAULT_DEPTH : depth;
		if(state.undo.length > depth) {
			state.undo.splice(0, state.undo.length - depth);
		}
	}
	if(group) {
		group.started = true;
	}
	state.redo = [];
	this.writeUndo(state);
};

// Run fn with all its writes recorded as one step; returns fn's result
methods.undoGroup = function(fn) {
	var outer = this.undoGroupState;
	if(!outer) {
		this.undoGroupState = {started: false};
	}
	try {
		return fn.call(this);
	} finally {
		if(!outer) {
			this.undoGroupState = null;
		}
	}
};

// True when undo (back = true) or redo has a step that fits the tiddler's current text
methods.undoAvailable = function(back) {
	var tiddler = this.wiki.getTiddler(this.tiddlerTitle),
		state = this.readUndo(),
		from = back ? state.undo : state.redo,
		entry = from[from.length - 1];
	return !!tiddler && !!entry && (tiddler.fields.text || "") === (back ? entry.after : entry.before);
};

/*
Undo (back = true) or redo the last step. Always consumes the key. Nothing happens in read-only wikis, while this view
has an open editor, or when there is no step.
*/
methods.undoStep = function(back) {
	if(this.isReadOnly() || this.editor) {
		return true;
	}
	var tiddler = this.wiki.getTiddler(this.tiddlerTitle),
		state = this.readUndo(),
		from = back ? state.undo : state.redo,
		entry = from[from.length - 1];
	if(!tiddler || !entry) {
		return true;
	}
	if((tiddler.fields.text || "") !== (back ? entry.after : entry.before)) {
		// Changed outside the outline since: the history no longer fits
		this.wiki.deleteTiddler(this.undoTitle());
		return true;
	}
	from.pop();
	var sel = this.selectionSnapshot();
	if(back) {
		entry.redoSel = sel;
		state.redo.push(entry);
	} else {
		entry.sel = sel;
		state.undo.push(entry);
	}
	this.writeUndo(state);
	var text = back ? entry.before : entry.after;
	this.lastWritten = text;
	this.wiki.addTiddler(new $tw.Tiddler(tiddler, {text: text}, this.wiki.getModificationFields()));
	this.restoreOthers(entry.others, back);
	this.applySnapshot(back ? entry.sel : (entry.redoSel || entry.sel));
	return true;
};

// The other tiddlers of an undo step (back) or a redo: each one as it was, while it is still as the step left it
methods.restoreOthers = function(others, back) {
	var wiki = this.wiki;
	$tw.utils.each(others || [], function(other) {
		var left = back ? other.after : other.before,
			wanted = back ? other.before : other.after,
			now = wiki.getTiddler(other.title);
		if(left ? !now || (now.fields.text || "") !== (left.text || "") : !!now) {
			return;
		}
		if(wanted) {
			wiki.addTiddler(new $tw.Tiddler(wanted));
		} else if(now) {
			wiki.deleteTiddler(other.title);
		}
	});
};

exports.install = function(proto) {
	$tw.utils.each(methods, function(fn, name) {
		proto[name] = fn;
	});
};
