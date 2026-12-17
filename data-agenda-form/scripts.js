/* =========================================================================
 * data-agenda-form — formulasire ergonomique de saisie DATA_AGENDA (Grist)
 * Widget jetable ("throwaway") — JS vanilla, aucune dépendance.
 * Écriture : grist.docApi.addRecord / updateRecord / applyUserActions.
 * Mode démo : window.grist absent -> données fictives, log console.
 * ========================================================================= */
"use strict";

/* ---------- Constantes ---------- */
var TABLE_ID = "DATA_AGENDA";            // repli si détection impossible
var KNOWN_TYPES = ["Journée d'étude", "Table ronde", "Projection/Débat", "Autre"];
var REF_TABLES = ["PROGRAMME", "DATA_PROJET", "STRUCTURE"];
var LABEL_CANDIDATES = {
  PROGRAMME: ["intitule", "titre", "nom", "libelle", "label", "sigle", "code"],
  DATA_PROJET: ["nom", "intitule", "titre", "acronyme", "sigle", "label", "libelle"],
  STRUCTURE: ["nom", "intitule", "sigle", "label", "libelle", "acronyme", "raison_sociale"]
};

/* ---------- État ---------- */
var state = {
  connected: false,          // API Grist disponible
  demo: false,               // mode démo actif
  tableId: TABLE_ID,
  records: [],               // événements DATA_AGENDA {id, fields}
  refData: {},               // REF_TABLES -> [{id, label}]
  refLabelCol: {},           // REF_TABLES -> colonne libellé détectée
  refAccessOk: {},           // REF_TABLES -> booléen
  sessionAdds: [],           // records créés pendant la session
  editingId: null,           // id en cours de modification
  filters: { q: "", types: {}, prog: "ALL" },
  sortAsc: true,
  selectedRefs: { PROGRAMME: [], DATA_PROJET: [], STRUCTURE: [] },
  refFreeText: {},           // repli texte libre (accès refusé) par table
  nextDemoId: 900,
  detailPromise: null
};

/* ---------- Petits utilitaires ---------- */
function $(id) { return document.getElementById(id); }
function esc(s) {
  return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
    return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
  });
}
function clean(v) {
  if (v == null) return "";
  if (Array.isArray(v)) return v.join(", ");
  if (typeof v === "object") {
    var k = Object.keys(v);
    if (k.length) {
      var o = {};
      k.forEach(function (key) { o[key] = v[key]; });
      return JSON.stringify(o);
    }
    return "";
  }
  return String(v);
}
function hasValue(v) { return v !== null && v !== undefined && String(v).trim() !== ""; }
function pad2(n) { return (n < 10 ? "0" : "") + n; }

/* secondes UTC (DateTime Grist Europe/Paris) <-> JS */
function toEpoch(d) { return Math.floor(new Date(d).getTime() / 1000); }
function fromEpoch(s) { return new Date((s || 0) * 1000); }

/* Référence List Grist -> tableau d'ids NUMÉRIQUES (accepte ["L",a,b], [a,b],
 * codes "r" ["r",table,[ids]] ; les valeurs non numériques sont écartées) */
function refIds(v) {
  if (!Array.isArray(v)) return [];
  var arr = v;
  if (typeof arr[0] === "string") arr = arr.slice(1); /* codes GristObjCode "L"/"r" */
  if (arr.length === 1 && Array.isArray(arr[0])) arr = arr[0];
  else if (typeof arr[0] === "string" && Array.isArray(arr[1])) arr = arr[1]; /* ["r", tableId, [ids]] */
  return arr.filter(function (x) { return typeof x === "number" && isFinite(x); });
}

/* Normalisation des résultats fetchTable vers [{id, fields}] — l'API Grist
 * renvoie un objet TableData/RecordMap, pas un tableau. Robustesse aux formes :
 *  - tableau [{id, fields}] (mode démo, onRecords)          -> tel quel
 *  - {id:[...], records:{rowId:{id, fields}|fields bruts}}  -> normalisé
 *  - RecordMap plat {rowId: {id, fields}|fields bruts}      -> normalisé
 *  - toute autre valeur                                     -> []          */
function normalizeRecords(x) {
  function toRecord(rowId, rec) {
    if (rec && typeof rec === "object" && !Array.isArray(rec)) {
      if (rec.fields && typeof rec.fields === "object") {
        return { id: rec.id != null ? rec.id : rowId, fields: rec.fields };
      }
      return { id: rec.id != null ? rec.id : rowId, fields: rec };
    }
    return { id: rowId, fields: {} };
  }
  if (Array.isArray(x)) return x;
  if (x && typeof x === "object") {
    /* Forme TableData Grist : {id:[...], records:{rowId:…}} */
    if (Array.isArray(x.id) && x.records && typeof x.records === "object") {
      return x.id.map(function (rowId) { return toRecord(rowId, x.records[rowId]); });
    }
    /* Forme colonnaire plate (fetchTable API réelle) : {id:[...], colId:[...]} —
     * sans cette branche, ces clés de colonnes étaient prises pour des rowIds
     * ("#bureau_scientifique", "#co_porteurs", "#display", "#document_id"…). */
    var flatKeys = Object.keys(x).filter(function (k) { return k !== "id"; });
    if (Array.isArray(x.id) && flatKeys.length && flatKeys.every(function (k) { return Array.isArray(x[k]); })) {
      return x.id.map(function (rowId, i) {
        var fields = {};
        flatKeys.forEach(function (k) { fields[k] = x[k][i]; });
        return { id: rowId, fields: fields };
      });
    }
    /* RecordMap plat {rowId: …} */
    var keys = Object.keys(x);
    if (keys.length && typeof x[keys[0]] === "object" && !Array.isArray(x.id)) {
      return keys.map(function (rowId) { return toRecord(rowId, x[rowId]); });
    }
  }
  return [];
}

/* datetime-local (heure locale) <-> epoch secondes (minuit local si allDay) */
function localDateTimeString(d) {
  return d.getFullYear() + "-" + pad2(d.getMonth() + 1) + "-" + pad2(d.getDate()) +
    "T" + pad2(d.getHours()) + ":" + pad2(d.getMinutes());
}
function parseLocalInput(v, allDay) {
  if (!v) return null;
  if (allDay) v = v.slice(0, 10) + "T00:00";
  var d = new Date(v);
  if (isNaN(d.getTime())) return null;
  return Math.floor(d.getTime() / 1000);
}

/* Formatage français */
var fmtDate = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "long", year: "numeric" });
var fmtTime = new Intl.DateTimeFormat("fr-FR", { hour: "2-digit", minute: "2-digit" });
function fmtDayMonth(d) { return { d: pad2(d.getDate()), m: d.toLocaleString("fr-FR", { month: "short" }).replace(".", "") }; }
function fmtRange(debutSec, finSec, allDay) {
  var d1 = fromEpoch(debutSec), s = "";
  if (allDay) {
    s = fmtDate.format(d1);
    if (finSec && fromEpoch(finSec).toDateString() !== d1.toDateString()) {
      s += " → " + fmtDate.format(fromEpoch(finSec));
    }
    return s;
  }
  s = fmtDate.format(d1) + " · " + fmtTime.format(d1);
  if (finSec) s += "–" + fmtTime.format(fromEpoch(finSec));
  return s;
}
function isUpcoming(r) {
  var d = r.fields.debut;
  if (!d) return false;
  var todayStart = new Date(); todayStart.setHours(0, 0, 0, 0);
  return d * 1000 >= todayStart.getTime();
}

/* ---------- Données fictives (mode démo) ---------- */
function demoData() {
  var now = new Date(); now.setHours(0, 0, 0, 0);
  var day = 86400;
  var mk = function (offDays, title, type, lieu, desc, opts) {
    var debut = toEpoch(now) + offDays * day;
    var r = { id: 100 + 100 + offDays, fields: {
      debut: debut,
      fin: debut + 3 * 3600,
      intitule_titre: title,
      courte_presentation_avec_nom_des_intervenants_si_pertinent: desc,
      visible: true,
      lieu: lieu,
      type: type,
      nom_prenom: "Équipe SPHINX",
      contact: "contact@sphinx.fr",
      lien: "",
      projet: ["L"], programme: ["L"], institutions_organisatrices: ["L"]
    } };
    if (opts) Object.keys(opts).forEach(function (k) { r.fields[k] = opts[k]; });
    return r;
  };
  return [
    mk(-12, "Séminaire mensuel SPHINX", "Autre", "INHA, salle Vasari", "Séance du séminaire — retours du programme.", { projet: ["L", 1] }),
    mk(4, "Journée d'étude : matérialités du patrimoine", "Journée d'étude", "Auditorium, BnF", "Intervenants : à confirmer.", { programme: ["L", 1], institutions_organisatrices: ["L", 1] }),
    mk(9, "Table ronde : archives et IA", "Table ronde", "Campus Condorcet", "Table ronde ouverte au public.", { fin: 0, programme: ["L", 2] }),
    mk(21, "Projection/Débat : films de recherche", "Projection/Débat", "Cinéma Le Bal", "Projection suivie d'un débat.", { visible: false })
  ];
}
function demoRefs() {
  return {
    PROGRAMME: [{ id: 1, label: "SPHINX — programme global" }, { id: 2, label: "WP2 — Sources et corpus" }],
    DATA_PROJET: [{ id: 1, label: "Matérialités" }, { id: 2, label: "IA et archives" }],
    STRUCTURE: [{ id: 1, label: "CNRS — UMR 0000" }, { id: 2, label: "BnF" }]
  };
}
/* ---------- Couche API Grist ---------- */
function isApiOk() { return typeof window.grist !== "undefined" && window.grist.ready; }

function log() {
  var args = Array.prototype.slice.call(arguments);
  if (window.console && console.log) console.log.apply(console, ["[data-agenda-form]"].concat(args));
}

function pickLabelCol(tableId, sampleRecord) {
  var cands = LABEL_CANDIDATES[tableId] || ["nom", "intitule", "titre", "sigle", "label"];
  for (var i = 0; i < cands.length; i++) {
    if (Object.prototype.hasOwnProperty.call(sampleRecord, cands[i])) return cands[i];
  }
  var keys = Object.keys(sampleRecord);
  for (var j = 0; j < keys.length; j++) {
    var v = sampleRecord[keys[j]];
    if (typeof v === "string") return keys[j];
  }
  return "id";
}

/* Lecture des références (PROGRAMME / DATA_PROJET / STRUCTURE) */
function loadRefTable(tableId) {
  return grist.docApi.fetchTable(tableId).then(function (rows) {
    /* DEBUG temporaire (hotfix #5) : forme brute renvoyee par fetchTable */
    if (Array.isArray(rows)) log("DEBUG refs " + tableId + " raw: tableau, n=" + rows.length);
    else if (rows && typeof rows === "object") log("DEBUG refs " + tableId + " raw: objet, cles=" + Object.keys(rows).slice(0, 15).join(","));
    rows = normalizeRecords(rows);
    log("DEBUG refs " + tableId + " normalise n=" + rows.length);
    state.refAccessOk[tableId] = true;
    var labelCol = "id", sample = {};
    if (rows.length) {
      sample = rows[0].fields || {};
      labelCol = pickLabelCol(tableId, sample);
    }
    log("DEBUG refs " + tableId + " labelCol=" + labelCol + " sample=" + JSON.stringify(sample).slice(0, 150));
    state.refLabelCol[tableId] = labelCol;
    state.refData[tableId] = rows.map(function (r) {
      var f = r.fields || {};
      return { id: r.id, label: hasValue(f[labelCol]) ? String(f[labelCol]) : ("#" + r.id) };
    });
    state.refData[tableId].sort(function (a, b) { return a.label.localeCompare(b.label, "fr"); });
  }).catch(function (e) {
    state.refAccessOk[tableId] = false;
    state.refData[tableId] = [];
    log("Accès refusé à " + tableId + " — repli champ texte libre.", e);
  });
}

/* Détection de la table : selectedTable validée par le schéma, sinon DATA_AGENDA */
function detectTableId() {
  var P = function (t) {
    return grist.docApi.fetchTableSchema(t).then(function (s) {
      if (!state.schemaCache) state.schemaCache = {};
      state.schemaCache[t] = s; /* mutualisé avec loadTypeChoices */
      return s;
    }).catch(function () { return null; });
  };
  function hasAgendaCols(schema) {
    if (!schema || !schema.columns) return false;
    var cols = schema.columns.map(function (c) { return c.colId; });
    return cols.indexOf("debut") >= 0 && cols.indexOf("intitule_titre") >= 0;
  }
  var chain = Promise.resolve(TABLE_ID);
  if (grist.selectedTable && typeof grist.selectedTable === "function") {
    chain = grist.selectedTable().then(function (t) {
      if (t && typeof t === "string" && t !== TABLE_ID) {
        return P(t).then(function (sch) {
          return hasAgendaCols(sch) ? t : "DATA_AGENDA";
        });
      }
      return "DATA_AGENDA";
    }).catch(function () { return "DATA_AGENDA"; });
  }
  return chain.then(function (t) {
    state.tableId = t;
    log("Table cible :", state.tableId);
    return t;
  });
}

/* Choix autorisés de la colonne Choice `type` (DATA_AGENDA) */
function extractTypeChoices(schema) {
  if (!schema) return [];
  var cols = Array.isArray(schema) ? schema : (schema.columns || []);
  var col = null;
  for (var i = 0; i < cols.length; i++) {
    if ((cols[i].colId || cols[i].id) === "type") { col = cols[i]; break; }
  }
  if (!col || !col.fields) return [];
  var ch = col.fields.choices;
  if (!Array.isArray(ch)) return [];
  /* Repli défensif : encoding GristObjCode List ["L", ...] si présent */
  if (ch.length === 1 && ch[0] === "L") return [];
  if (ch.length > 1 && ch[0] === "L") return ch.slice(1);
  return ch.filter(function (c) { return typeof c === "string" && c.length; });
}

/* Remplit le select #f-type : option vide conservée, valeur préservée si présente */
function fillTypeSelect(choices, preserve) {
  var sel = $("f-type");
  if (!sel) return;
  var prev = preserve != null ? preserve : sel.value;
  sel.innerHTML = "";
  var empty = document.createElement("option");
  empty.value = "";
  empty.textContent = "— Choisir un type —";
  sel.appendChild(empty);
  (choices || []).forEach(function (c) {
    var o = document.createElement("option");
    o.value = String(c);
    o.textContent = String(c);
    sel.appendChild(o);
  });
  sel.value = "";
  if (prev !== "") {
    var found = false;
    var kids = sel.children || [];
    for (var i = 0; i < kids.length; i++) {
      if (String(kids[i].value) === String(prev)) { found = true; break; }
    }
    sel.value = found ? prev : "";
  }
}

/* Alimentation #f-type depuis le schéma réel : schéma -> records (collectTypes) -> KNOWN_TYPES */
function loadTypeChoices() {
  var sel = $("f-type");
  var prev = sel ? sel.value : "";
  /* Chaîne de repli : choix du schéma -> valeurs réelles des records -> KNOWN_TYPES (dernier recours) */
  var fallback = function () {
    var recTypes = collectTypes();
    log("DEBUG type: repli records, choix=" + JSON.stringify(recTypes) + " (KNOWN_TYPES si vide)");
    fillTypeSelect(recTypes.length ? recTypes : KNOWN_TYPES, prev);
  };
  var cached = state.schemaCache ? state.schemaCache[state.tableId] : null;
  var pr = cached ? Promise.resolve(cached)
    : (grist.docApi && grist.docApi.fetchTableSchema ? grist.docApi.fetchTableSchema(state.tableId)
      : Promise.reject(new Error("fetchTableSchema indisponible")));
  return pr.then(function (schema) {
    var choices = extractTypeChoices(schema);
    log("DEBUG type: schema choices extraits=" + JSON.stringify(choices));
    if (choices && choices.length) fillTypeSelect(choices, prev);
    else fallback();
  }).catch(function () { fallback(); });
}

function loadAgendaRecords() {
  return grist.docApi.fetchTable(state.tableId).then(function (rows) {
    /* DEBUG temporaire (hotfix #5) : forme brute + 1er echantillon programme/type */
    if (Array.isArray(rows)) log("DEBUG agenda raw: tableau, n=" + rows.length);
    else if (rows && typeof rows === "object") log("DEBUG agenda raw: objet, cles=" + Object.keys(rows).slice(0, 15).join(","));
    state.records = normalizeRecords(rows);
    log("DEBUG agenda normalise n=" + state.records.length + " premier={p:" +
      JSON.stringify(state.records[0] ? state.records[0].fields.programme : null) + ",t:" +
      JSON.stringify(state.records[0] ? state.records[0].fields.type : null) + "}");
    renderList();
  });
}

/* Lecture complète : tables refs + records agenda */
function refreshAll() {
  var jobs = REF_TABLES.map(function (t) { return loadRefTable(t); });
  jobs.push(loadAgendaRecords());
  jobs.push(detectTableId());
  return Promise.all(jobs).then(function () {
    /* Le select type est rempli APRÈS chargement des records (pas de course) */
    return loadTypeChoices();
  }).then(function () {
    buildRefControls();
    renderList();
  });
}

/* Écriture */
function apiAddRecord(fields) {
  /* HOTFIX #6 : sur les versions récentes de Grist, le tuple d'action AddRecord est
   * ["AddRecord", table_id, row_id, fields] — row_id EXPLICITE (actions.py core main :
   * AddRecord = (table_id, row_id, columns) ; row_id=null -> allocation auto).
   * Sans ce null, le 3e élément (column_values) est décalé -> sandbox :
   * "AddRecord.__new__() missing 1 required positional argument: 'column_values'". */
  if (grist.docApi && grist.docApi.addRecord) {
    return grist.docApi.addRecord(state.tableId, fields);
  }
  var action = ["AddRecord", state.tableId, null, fields];
  log("DEBUG write AddRecord:", JSON.stringify({ action: action, fieldKeys: Object.keys(fields || {}) }));
  return grist.docApi.applyUserActions([action]).then(function (r) { return r[0]; });
}
function apiUpdateRecord(id, fields) {
  /* UpdateRecord = (table_id, row_id, columns) : notre tuple est déjà correct. */
  if (grist.docApi && grist.docApi.updateRecord) {
    return grist.docApi.updateRecord(state.tableId, id, fields);
  }
  var action = ["UpdateRecord", state.tableId, id, fields];
  log("DEBUG write UpdateRecord:", JSON.stringify({ action: action, fieldKeys: Object.keys(fields || {}) }));
  return grist.docApi.applyUserActions([action]);
}
function apiDeleteRecords(ids) {
  /* BulkRemoveRecord = (table_id, row_ids) : inchangé. */
  var action = ["BulkRemoveRecord", state.tableId, ids];
  log("DEBUG write BulkRemoveRecord:", JSON.stringify({ action: action }));
  return grist.docApi.applyUserActions([action]);
}

/* ---------- Composant multi-sélection avec recherche ---------- */
function buildRefControl(tableId, wrapId, containerId) {
  var wrap = $(wrapId); if (!wrap) return;
  var container = $(containerId);
  container.innerHTML = "";
  if (!state.refAccessOk[tableId]) {
    /* Repli : champ texte libre (accès restreint) */
    var note = document.createElement("div");
    note.className = "ref-freetext-note";
    note.textContent = "⚠ Accès limité : saisie libre (non liée à la table " + tableId + ").";
    var input = document.createElement("input");
    input.type = "text";
    input.id = "ref-free-" + tableId;
    input.placeholder = "Valeurs libres, séparées par des virgules (non enregistrées dans la référence)";
    input.addEventListener("input", function () { state.refFreeText[tableId] = input.value; });
    if (state.refFreeText[tableId]) input.value = state.refFreeText[tableId];
    container.append(note, input);
    return;
  }
  var items = state.refData[tableId] || [];
  if (!items.length) {
    container.textContent = "(aucune entrée dans " + tableId + ")";
    return;
  }
  var btn = document.createElement("button");
  btn.type = "button"; btn.className = "ref-search";
  btn.textContent = "Choisir…";
  var selectedBox = document.createElement("div");
  selectedBox.className = "ref-selected";
  var drop = document.createElement("div");
  drop.className = "ref-drop"; drop.hidden = true;
  var search = document.createElement("input");
  search.type = "search"; search.placeholder = "Rechercher…";
  var listEl = document.createElement("div");
  drop.append(search, listEl);

  function renderSelected() {
    selectedBox.innerHTML = "";
    (state.selectedRefs[tableId] || []).forEach(function (id) {
      /* Garde anti "#colId" : un id de record est toujours numerique */
      if (typeof id !== "number" || !isFinite(id)) { log("DEBUG chip non-numerique ignore:", id); return; }
      var item = items.find(function (x) { return x.id === id; });
      var tag = document.createElement("span");
      tag.className = "ref-tag";
      var x = document.createElement("button");
      x.type = "button"; x.textContent = "×";
      x.title = "Retirer";
      x.addEventListener("click", function (ev) { ev.stopPropagation(); toggle(id); });
      tag.append(document.createTextNode(esc(item ? item.label : ("#" + id))), x);
      selectedBox.appendChild(tag);
    });
  }
  function renderList() {
    var q = search.value.trim().toLowerCase();
    listEl.innerHTML = "";
    items.forEach(function (item) {
      if (q && item.label.toLowerCase().indexOf(q) < 0) return;
      var lab = document.createElement("label");
      lab.className = "ref-item";
      var cb = document.createElement("input");
      cb.type = "checkbox";
      cb.checked = (state.selectedRefs[tableId] || []).indexOf(item.id) >= 0;
      cb.addEventListener("change", function () { toggle(item.id); });
      lab.append(cb, document.createTextNode(" " + item.label));
      listEl.appendChild(lab);
    });
  }
  function toggle(id) {
    var arr = state.selectedRefs[tableId] || [];
    var i = arr.indexOf(id);
    if (i >= 0) arr.splice(i, 1); else arr.push(id);
    state.selectedRefs[tableId] = arr;
    renderSelected(); renderList(); renderPreview(); updateRefHint();
  }
  btn.addEventListener("click", function (ev) {
    ev.stopPropagation();
    var willShow = drop.hidden;
    document.querySelectorAll(".ref-drop").forEach(function (d) { d.hidden = true; });
    drop.hidden = !willShow;
    if (willShow) { search.value = ""; renderList(); search.focus(); }
  });
  search.addEventListener("input", renderList);
  document.addEventListener("click", function () { drop.hidden = true; });

  container.append(btn, selectedBox, drop);
  renderSelected();
}
function buildRefControls() {
  buildRefControl("PROGRAMME", "ref-programme-wrap", "ref-programme");
  buildRefControl("DATA_PROJET", "ref-projet-wrap", "ref-projet");
  buildRefControl("STRUCTURE", "ref-struct-wrap", "ref-struct");
}
function updateRefHint() {
  var n = REF_TABLES.reduce(function (acc, t) {
    return acc + (state.refAccessOk[t] ? (state.selectedRefs[t] || []).length : 0);
  }, 0);
  if (n) $("ref-hint").textContent = n + " référence(s) sélectionnée(s)";
}
/* ---------- Formulaire : presets, aperçu, soumission ---------- */
function currentAllDay() { return !!$("f-allday").checked; }

function applyPreset(name) {
  var deb = $("f-debut"), fin = $("f-fin"), d;
  switch (name) {
    case "today":
      d = new Date(); d.setMinutes(0, 0, 0); d.setHours(d.getHours() + 1);
      deb.value = localDateTimeString(d); break;
    case "tomorrow":
      d = new Date(); d.setDate(d.getDate() + 1); d.setHours(9, 0, 0, 0);
      deb.value = localDateTimeString(d); break;
    case "plus1":
      if (deb.value) { d = new Date(deb.value); d.setDate(d.getDate() + 1); deb.value = localDateTimeString(d); }
      break;
    case "plus2h":
      if (deb.value) {
        d = new Date(deb.value); d.setHours(d.getHours() + 2);
        fin.value = localDateTimeString(d);
        $("f-allday").checked = false;
      }
      break;
    case "clear-fin":
      fin.value = ""; break;
  }
  syncAllDay(); renderPreview();
}

function onAllDayChange() {
  var allDay = currentAllDay();
  var deb = $("f-debut"), fin = $("f-fin");
  if (allDay) {
    if (deb.value) deb.value = deb.value.slice(0, 10) + "T00:00";
    if (fin.value) fin.value = fin.value.slice(0, 10) + "T00:00";
  }
  renderPreview();
}
function syncAllDay() {
  /* ré-applique l'heure minuit quand tout le jour est coché */
  if (!currentAllDay()) return;
  var deb = $("f-debut"), fin = $("f-fin");
  if (deb.value) deb.value = deb.value.slice(0, 10) + "T00:00";
  if (fin.value) fin.value = fin.value.slice(0, 10) + "T00:00";
}

function collectFields() {
  var allDay = currentAllDay();
  var f = {};
  var title = $("f-title").value.trim();
  if (title) f.intitule_titre = title;
  var dSec = parseLocalInput($("f-debut").value, allDay);
  var fSec = parseLocalInput($("f-fin").value, allDay);
  if (dSec) f.debut = dSec;
  if (fSec) f.fin = fSec;
  var type = $("f-type").value;
  if (type) f.type = type;
  var lieu = $("f-lieu").value.trim();
  if (lieu) f.lieu = lieu;
  var desc = $("f-desc").value.trim();
  if (desc) f.courte_presentation_avec_nom_des_intervenants_si_pertinent = desc;
  var nom = $("f-nom").value.trim();
  if (nom) f.nom_prenom = nom;
  var contact = $("f-contact").value.trim();
  if (contact) f.contact = contact;
  var lien = $("f-lien").value.trim();
  if (lien) f.lien = lien;
  f.visible = $("f-visible").checked;
  /* Références multiples : encodage GristObjCode à plat obligatoire ["L", id1, id2] */
  REF_TABLES.forEach(function (t) {
    var col = t === "PROGRAMME" ? "programme" : t === "DATA_PROJET" ? "projet" : "institutions_organisatrices";
    var ids = (state.selectedRefs[t] || []).slice();
    if (ids.length) f[col] = ["L"].concat(ids);
  });
  return f;
}

function findDuplicate(debSec, title) {
  if (!debSec || !title) return null;
  return state.records.find(function (r) {
    return r.fields.debut === debSec &&
      String(r.fields.intitule_titre || "").trim().toLowerCase() === title.toLowerCase();
  });
}

function showError(msg) {
  var el = $("form-error");
  el.textContent = msg;
  el.hidden = false;
}
function clearError() { $("form-error").hidden = true; }

function showSuccess(record) {
  var b = $("success-banner");
  b.hidden = false;
  var card = document.createElement("div");
  card.className = "event-item next";
  card.innerHTML = eventItemHTML(record);
  b.appendChild(card);
}

function resetForm() {
  state.editingId = null;
  $("agenda-form").reset();
  $("f-visible").checked = true;
  Object.keys(state.selectedRefs).forEach(function (k) { state.selectedRefs[k] = []; });
  state.refFreeText = {};
  $("preview-dates").textContent = "";
  $("edit-banner").hidden = true;
  $("form-title").textContent = "Nouvel événement";
  $("btn-submit").textContent = "Ajouter à l'agenda";
  clearError();
  buildRefControls();
  renderPreview();
}

function onSubmit(ev) {
  ev.preventDefault();
  clearError();
  var title = $("f-title").value.trim();
  var deb = $("f-debut").value;
  var allDay = currentAllDay();
  var debSec = parseLocalInput(deb, allDay);
  if (!title) return showError("Le titre est obligatoire.");
  if (!debSec) return showError("La date de début est obligatoire et doit être valide.");

  var fields = collectFields();
  var editing = state.editingId !== null;

  /* Refs en repli texte libre : ne peut pas être écrit dans la référence */
  var freeRefs = REF_TABLES.filter(function (t) {
    return !state.refAccessOk[t] && hasValue(state.refFreeText[t]);
  });
  if (freeRefs.length && state.connected && !window.confirm(
    "Accès restreint aux tables de référence : les valeurs saisies librement pour " +
    freeRefs.join(", ") + " ne seront pas enregistrées dans les colonnes de référence. Continuer malgré tout ?"
  )) return;

  /* Anti-doublon (clef d'upsert du script d'extraction : debut + intitule_titre) */
  if (!editing && !state.demo) {
    var dup = findDuplicate(debSec, title);
    if (dup && !window.confirm(
      "Il existe déjà un événement avec le même titre et la même date (record #" + dup.id + ").\nAjouter quand même ?"
    )) return;
  }

  var promise;
  if (state.demo) {
    promise = Promise.resolve(state.nextDemoId++).then(function (id) {
      var rec = { id: id, fields: {} };
      Object.keys(fields).forEach(function (k) { rec.fields[k] = fields[k]; });
      var i = state.records.findIndex(function (r) { return r.id === id; });
      if (editing && i >= 0) state.records[i] = rec;
      else state.records.push(rec);
      log("DÉMO — création/modification simulée :", rec);
      return id;
    });
  } else if (editing) {
    promise = apiUpdateRecord(state.editingId, fields).then(function () { return state.editingId; });
  } else {
    promise = apiAddRecord(fields);
  }

  promise.then(function (id) {
    if (state.demo) {
      var created = state.records.find(function (r) { return r.id === id; });
      state.sessionAdds.push(created);
      renderList();
      showSuccess(created);
      renderSessionAdds();
      resetForm();
      return;
    }
    return grist.docApi.fetchTable(state.tableId).then(function (fetched) {
      state.records = normalizeRecords(fetched);
      var created = state.records.find(function (r) { return r.id === id; }) || { id: id, fields: fields };
      state.sessionAdds.push(created);
      renderList();
      showSuccess(created);
      renderSessionAdds();
      resetForm();
    });
  }).catch(function (e) {
    log("Erreur lors de l'écriture :", e);
    showError("Échec de l'enregistrement : " + (e && e.message ? e.message : String(e)) +
      " — vos saisies sont conservées.");
  });
}
/* ---------- Aperçu live "carte agenda" ---------- */
function renderPreview() {
  var title = $("f-title").value.trim();
  var allDay = currentAllDay();
  var dSec = parseLocalInput($("f-debut").value, allDay);
  var fSec = parseLocalInput($("f-fin").value, allDay);
  $("preview-dates").textContent = dSec ? fmtRange(dSec, fSec, allDay) : "";
  var list = $("event-list");
  var prev = document.getElementById("live-preview");
  if (prev) prev.remove();
  if (!title && !dSec) return;
  var card = document.createElement("div");
  card.id = "live-preview";
  card.className = "event-item next";
  var tile = document.createElement("div");
  tile.className = "date-tile";
  if (dSec) {
    var dd = fmtDayMonth(fromEpoch(dSec));
    tile.innerHTML = '<div class="d">' + esc(dd.d) + '</div><div class="m">' + esc(dd.m) + "</div>";
  }
  var main = document.createElement("div");
  main.className = "event-main";
  var t = document.createElement("div");
  t.className = "event-title";
  t.textContent = title || "(sans titre)";
  var meta = document.createElement("div");
  meta.className = "event-meta";
  var bits = [];
  if (dSec) bits.push(fmtRange(dSec, fSec, allDay));
  var lieu = $("f-lieu").value.trim();
  if (lieu) bits.push(lieu);
  meta.textContent = bits.join(" — ");
  main.append(t, meta);
  var type = $("f-type").value;
  if (type) {
    var badge = document.createElement("span");
    badge.className = "badge-type";
    badge.textContent = type;
    main.appendChild(badge);
  }
  card.append(tile, main);
  list.parentNode.insertBefore(card, list);
}

/* ---------- Liste : recherche, filtres, tri ---------- */
function collectTypes() {
  var set = {};
  /* Valeurs RÉELLES uniquement (pas de fusion des constantes de test KNOWN_TYPES :
   * les chips et le select type doivent refléter les données, pas un repli). */
  state.records.forEach(function (r) { if (hasValue(r.fields.type)) set[r.fields.type] = true; });
  return Object.keys(set);
}
function collectPrograms() {
  var map = {};
  state.records.forEach(function (r) {
    refIds(r.fields.programme).forEach(function (id) { map[id] = state.refData.PROGRAMME.find(function (x) { return x.id === id; }); });
  });
  var list = Object.keys(map).map(function (k) { return map[k]; }).filter(Boolean);
  list.sort(function (a, b) { return a.label.localeCompare(b.label, "fr"); });
  return list;
}

function filteredRecords() {
  var q = state.filters.q.toLowerCase().trim();
  var types = state.filters.types;
  var prog = state.filters.prog;
  return state.records.filter(function (r) {
    var f = r.fields;
    if (types && Object.keys(types).length && !types[f.type]) return false;
    if (prog !== "ALL" && refIds(f.programme).indexOf(Number(prog)) < 0) return false;
    if (q) {
      var hay = [f.intitule_titre, f.lieu, f.courte_presentation_avec_nom_des_intervenants_si_pertinent, f.nom_prenom]
        .map(function (v) { return String(v || "").toLowerCase(); })
        .join(" \u0001 ");
      if (hay.indexOf(q) < 0) return false;
    }
    return true;
  }).sort(function (a, b) {
    var da = a.fields.debut || 0, db = b.fields.debut || 0;
    return state.sortAsc ? da - db : db - da;
  });
}

function eventItemHTML(r) {
  var f = r.fields;
  var dd = f.debut ? fmtDayMonth(fromEpoch(f.debut)) : null;
  var tile = dd
    ? '<div class="date-tile"><div class="d">' + esc(dd.d) + '</div><div class="m">' + esc(dd.m) + "</div></div>"
    : '<div class="date-tile"><div class="d">–</div><div class="m">&nbsp;</div></div>';
  var bits = [];
  if (f.debut) bits.push(fmtRange(f.debut, f.fin, isAllDay(r)));
  if (f.lieu) bits.push(f.lieu);
  var upcoming = isUpcoming(r) ? '<span class="tag-next">À VENIR</span>' : "";
  return (
    tile +
    '<div class="event-main">' +
    '<div class="event-title">' + esc(f.intitule_titre || "(sans titre)") + " " + upcoming + "</div>" +
    '<div class="event-meta">' + esc(bits.join(" — ")) + "</div>" +
    (f.type ? '<span class="badge-type">' + esc(f.type) + "</span>" : "") +
    "</div>"
  );
}
function isAllDay(rec) {
  var ff = rec && rec.fields ? rec.fields : (rec || {});
  var d = ff.debut, fin = ff.fin;
  if (!d) return false;
  var d1 = fromEpoch(d), d2 = fin ? fromEpoch(fin) : null;
  return d1.getHours() === 0 && d1.getMinutes() === 0 && (!d2 || (d2.getHours() === 0 && d2.getMinutes() === 0));
}

function renderList() {
  var list = $("event-list");
  var empty = $("list-empty");
  var items = filteredRecords();
  $("list-count").textContent = items.length + " événement" + (items.length > 1 ? "s" : "");
  empty.hidden = items.length > 0;
  list.innerHTML = "";
  var frag = document.createDocumentFragment();
  items.forEach(function (r) {
    var el = document.createElement("div");
    el.className = "event-item" + (isUpcoming(r) ? " next" : "");
    el.setAttribute("data-id", r.id);
    el.innerHTML = eventItemHTML(r);
    el.addEventListener("click", function () { openDetail(r.id); });
    frag.appendChild(el);
  });
  list.appendChild(frag);
  renderPreview();
}

function renderChips() {
  var box = $("type-chips");
  box.innerHTML = "";
  collectTypes().forEach(function (t) {
    var c = document.createElement("button");
    c.type = "button";
    c.className = "chip" + (state.filters.types[t] ? " active" : "");
    c.textContent = t;
    c.addEventListener("click", function () {
      if (state.filters.types[t]) delete state.filters.types[t];
      else state.filters.types[t] = true;
      renderChips(); renderList();
    });
    box.appendChild(c);
  });
}
function renderProgFilter() {
  var sel = $("f-prog-filter");
  var current = sel.value;
  sel.innerHTML = '<option value="ALL">Tous les programmes</option>';
  var progs = collectPrograms();
  progs.forEach(function (p) {
    var o = document.createElement("option");
    o.value = p.id;
    o.textContent = p.label;
    sel.appendChild(o);
  });
  if (progs.some(function (p) { return String(p.id) === current; })) sel.value = current;
}

/* ---------- Détail (modale) + Modifier / Supprimer ---------- */
function labelOf(r, col, tableId) {
  var ids = refIds(r.fields[col]);
  if (!ids.length) return "";
  return ids.map(function (id) {
    var it = (state.refData[tableId] || []).find(function (x) { return x.id === id; });
    return it ? it.label : "#" + id;
  }).join(", ");
}

function openDetail(id) {
  var r = state.records.find(function (x) { return x.id === id; });
  if (!r) return;
  var f = r.fields;
  var rows = [
    ["Titre", f.intitule_titre],
    ["Début", f.debut ? fmtRange(f.debut, null, false) : "—"],
    ["Fin", f.fin ? fmtRange(f.fin, null, false) : "—"],
    ["Type", f.type],
    ["Lieu", f.lieu],
    ["Description / intervenants", f.courte_presentation_avec_nom_des_intervenants_si_pertinent],
    ["Visible", f.visible === false ? "Non" : "Oui"],
    ["Nom / prénom", f.nom_prenom],
    ["Contact", f.contact],
    ["Lien", f.lien],
    ["Programme(s)", labelOf(r, "programme", "PROGRAMME")],
    ["Projet(s)", labelOf(r, "projet", "DATA_PROJET")],
    ["Institutions organisatrices", labelOf(r, "institutions_organisatrices", "STRUCTURE")]
  ];
  var html = '<div class="detail-grid">' + rows.map(function (row) {
    var v = clean(row[1]);
    if (!hasValue(v)) return "";
    return '<div class="detail-row"><div class="dl">' + esc(row[0]) + '</div><div class="dv">' +
      (row[0] === "Lien" && /^https?:\/\//i.test(v) ? '<a href="' + esc(v) + '" target="_blank" rel="noopener">' + esc(v) + "</a>" : esc(v)) +
      "</div></div>";
  }).join("") + "</div>";
  $("detail-content").innerHTML = html;
  $("detail-overlay").hidden = false;
  state.detailId = id;
}
function closeDetail() {
  $("detail-overlay").hidden = true;
  state.detailId = null;
}

function startEdit() {
  var id = state.detailId;
  if (id == null) return;
  var r = state.records.find(function (x) { return x.id === id; });
  if (!r) return;
  closeDetail();
  var f = r.fields;
  var allDay = isAllDay(r);
  $("f-title").value = f.intitule_titre || "";
  $("f-debut").value = f.debut ? localDateTimeString(fromEpoch(f.debut)) : "";
  $("f-fin").value = f.fin ? localDateTimeString(fromEpoch(f.fin)) : "";
  $("f-allday").checked = allDay;
  if (allDay) { if ($("f-debut").value) $("f-debut").value = $("f-debut").value.slice(0, 10) + "T00:00"; }
  $("f-type").value = f.type || "";
  $("f-lieu").value = f.lieu || "";
  $("f-desc").value = f.courte_presentation_avec_nom_des_intervenants_si_pertinent || "";
  $("f-nom").value = f.nom_prenom || "";
  $("f-contact").value = f.contact || "";
  $("f-lien").value = f.lien || "";
  $("f-visible").checked = f.visible !== false;
  state.selectedRefs.PROGRAMME = refIds(f.programme);
  state.selectedRefs.DATA_PROJET = refIds(f.projet);
  state.selectedRefs.STRUCTURE = refIds(f.institutions_organisatrices);
  state.editingId = id;
  $("edit-banner").hidden = false;
  $("edit-id").textContent = id;
  $("form-title").textContent = "Modifier l'événement #" + id;
  $("btn-submit").textContent = "Enregistrer les modifications";
  $("success-banner").hidden = true;
  clearError();
  buildRefControls();
  renderPreview();
  $("f-title").focus();
}

function deleteCurrent() {
  var id = state.detailId;
  if (id == null) return;
  var r = state.records.find(function (x) { return x.id === id; });
  if (!r) return;
  if (!window.confirm("Supprimer l'événement « " + (r.fields.intitule_titre || "#" + id) + " » ?")) return;
  var p = state.demo
    ? Promise.resolve().then(function () {
        state.records = state.records.filter(function (x) { return x.id !== id; });
        log("DÉMO — suppression simulée de #" + id);
      })
    : apiDeleteRecords([id]);
  p.then(function () {
    closeDetail();
    return state.demo ? null : loadAgendaRecords();
  }).then(function () {
    renderList(); renderProgFilter();
  }).catch(function (e) {
    log("Erreur suppression :", e);
    alert("Échec de la suppression : " + (e && e.message ? e.message : String(e)));
  });
}

/* ---------- Ajouts de session ---------- */
function renderSessionAdds() {
  var box = $("session-adds");
  var ul = $("session-list");
  ul.innerHTML = "";
  state.sessionAdds.forEach(function (r) {
    var li = document.createElement("li");
    var d = r.fields.debut ? fmtDate.format(fromEpoch(r.fields.debut)) : "sans date";
    li.textContent = d + " — " + (r.fields.intitule_titre || "#" + r.id);
    var btn = document.createElement("button");
    btn.type = "button"; btn.className = "link-btn";
    btn.textContent = "voir";
    btn.addEventListener("click", function () { openDetail(r.id); });
    li.appendChild(document.createTextNode(" "));
    li.appendChild(btn);
    ul.appendChild(li);
  });
  box.hidden = !state.sessionAdds.length;
}

/* ---------- Init / mode démo ---------- */
function bindEvents() {
  $("agenda-form").addEventListener("submit", onSubmit);
  $("btn-cancel-edit").addEventListener("click", resetForm);
  $("btn-another").addEventListener("click", function () { $("success-banner").hidden = true; });
  $("btn-sort").addEventListener("click", function () {
    state.sortAsc = !state.sortAsc;
    $("btn-sort").textContent = state.sortAsc ? "↑ Date" : "↓ Date";
    renderList();
  });
  $("f-search").addEventListener("input", function () { state.filters.q = this.value; renderList(); });
  $("f-prog-filter").addEventListener("change", function () { state.filters.prog = this.value; renderList(); });
  $("f-allday").addEventListener("change", onAllDayChange);
  document.querySelectorAll(".preset").forEach(function (b) {
    b.addEventListener("click", function () { applyPreset(b.getAttribute("data-preset")); });
  });
  ["f-title", "f-debut", "f-fin", "f-lieu", "f-type"].forEach(function (id) {
    $(id).addEventListener("input", renderPreview);
  });
  $("btn-close-detail").addEventListener("click", closeDetail);
  $("detail-overlay").addEventListener("click", function (ev) { if (ev.target === this) closeDetail(); });
  $("btn-edit").addEventListener("click", startEdit);
  $("btn-delete").addEventListener("click", deleteCurrent);
  document.addEventListener("keydown", function (ev) { if (ev.key === "Escape") closeDetail(); });
}

function enterDemoMode() {
  state.demo = true; state.connected = false;
  $("mode-badge").textContent = "DÉMO";
  $("mode-badge").className = "badge badge-demo";
  $("conn-status").textContent = "Hors Grist — données fictives (actions loguées en console)";
  state.records = demoData();
  state.refData = demoRefs();
  REF_TABLES.forEach(function (t) { state.refAccessOk[t] = true; });
  Object.keys(state.refData).forEach(function (t) {
    state.refLabelCol[t] = "label";
  });
  buildRefControls();
  fillTypeSelect(collectTypes());
  renderChips(); renderProgFilter(); renderList(); renderSessionAdds();
  log("Mode démo actif. Utilisez le formulaire ; les écritures sont simulées en mémoire.");
}

function enterLiveMode() {
  state.connected = true;
  $("mode-badge").textContent = "GRIST";
  $("mode-badge").className = "badge badge-live";
  // Déclaration des colonnes attendues par le widget (mapping config panel Grist).
  // name == colId réel DATA_AGENDA → auto-mapping 1:1, panneau sans « placeholders ».
  // Syntaxe officielle : grist.ready({requiredAccess, columns:[{name,title,type,optional}]})
  // (grist-core app/plugin/CustomSectionAPI.ts : ColumnToMap, ColumnsToMap).
  var WIDGET_COLUMNS = [
    { name: "intitule_titre", title: "Titre (intitulé)", type: "Text", optional: true },
    { name: "debut", title: "Début", type: "DateTime", optional: true },
    { name: "fin", title: "Fin", type: "DateTime", optional: true },
    { name: "type", title: "Type", type: "Choice", optional: true },
    { name: "lieu", title: "Lieu", type: "Text", optional: true },
    { name: "courte_presentation_avec_nom_des_intervenants_si_pertinent", title: "Courte présentation / intervenants", type: "Text", optional: true },
    { name: "nom_prenom", title: "Nom / prénom", type: "Text", optional: true },
    { name: "contact", title: "Contact", type: "Text", optional: true },
    { name: "lien", title: "Lien", type: "Text", optional: true },
    { name: "visible", title: "Visible (agenda public)", type: "Bool", optional: true },
    { name: "programme", title: "Programme(s)", type: "RefList", optional: true },
    { name: "projet", title: "Projet(s)", type: "RefList", optional: true },
    { name: "institutions_organisatrices", title: "Institutions organisatrices", type: "RefList", optional: true }
  ];
  grist.ready({ requiredAccess: "full", columns: WIDGET_COLUMNS });
  refreshAll().then(function () {
    renderChips(); renderProgFilter();
    $("conn-status").textContent = "Connecté — table « " + state.tableId + " »";
    log("Widget connecté à Grist, table", state.tableId);
  }).catch(function (e) {
    log("Erreur d'initialisation :", e);
    $("conn-status").textContent = "Erreur d'initialisation : " + (e && e.message ? e.message : e);
  });
}

function init() {
  bindEvents();
  renderPreview();
  if (isApiOk()) enterLiveMode();
  else enterDemoMode();
  if (window.grist && window.grist.onRecords && !state.demo) {
    /* Repli de lecture si fetchTable indisponible : onRecords de la table associée */
    grist.onRecords(function (records) {
      if (!state.records.length || state.refreshFromOnRecords) {
        state.records = records || [];
        renderList();
      }
    });
  }
}
if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", init);
} else {
  init();
}

