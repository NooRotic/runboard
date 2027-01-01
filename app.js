"use strict";
(() => {
  // src/core/lines.ts
  var KINDS = /* @__PURE__ */ new Set([
    "dog",
    "dog-edit",
    "same",
    "in",
    "board",
    "home",
    "place",
    "own",
    "yard",
    "pulled",
    "returned",
    "tag",
    "mark",
    "note",
    "enemy",
    "face",
    "side",
    "daymode",
    "void",
    "dts",
    "shift",
    "daynums",
    "count",
    "pps",
    "yardtime",
    "shiftnote",
    "roster",
    "ppslist",
    "ppsmark",
    "med",
    "care",
    "items"
  ]);
  var when = (l) => "at" in l && typeof l.at === "string" ? l.at : l.t;
  var two = (n) => String(n).padStart(2, "0");
  function stamp(d = /* @__PURE__ */ new Date()) {
    const off = -d.getTimezoneOffset();
    const sign = off >= 0 ? "+" : "-";
    const a = Math.abs(off);
    return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}T${two(d.getHours())}:${two(d.getMinutes())}:${two(d.getSeconds())}${sign}${two(Math.floor(a / 60))}:${two(a % 60)}`;
  }
  var dayOf = (t) => t.slice(0, 10);
  var today = (d = /* @__PURE__ */ new Date()) => dayOf(stamp(d));
  var newId = () => typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
  var lastN = 0;
  function makeLine(body, now = /* @__PURE__ */ new Date()) {
    lastN = Math.max(Date.now(), lastN + 1);
    return { id: newId(), t: stamp(now), n: lastN, ...body };
  }
  var rank = (l) => l.kind === "dog" || l.kind === "side" ? 0 : l.kind === "mark" && !l.dog ? 1 : 2;
  function inOrder(a, b) {
    if (a.t !== b.t) return a.t < b.t ? -1 : 1;
    if (a.n !== void 0 && b.n !== void 0 && a.n !== b.n) return a.n - b.n;
    return rank(a) - rank(b);
  }
  function normRun(s5) {
    const m = s5.trim().toUpperCase().replace(/\s+/g, "").match(/^([A-Z/]+)(\d+)?$/);
    if (!m) return s5.trim().toUpperCase();
    return m[2] ? `${m[1]} ${Number(m[2])}` : m[1];
  }

  // src/core/dayfile.ts
  var order = (a, b) => inOrder(a, b) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
  function toDayFile(lines) {
    return [...lines].sort(order).map((l) => JSON.stringify(l)).join("\n") + "\n";
  }
  function parseDayFile(text) {
    const lines = [];
    let bad = 0;
    for (const raw of text.split(/\r?\n/)) {
      if (!raw.trim()) continue;
      try {
        const o = JSON.parse(raw);
        if (o && typeof o.id === "string" && typeof o.t === "string" && KINDS.has(o.kind)) lines.push(o);
        else bad++;
      } catch {
        bad++;
      }
    }
    return { lines: lines.sort(order), bad };
  }
  function joinKnownDogs(lines, dogs, now = /* @__PURE__ */ new Date(), which = /* @__PURE__ */ new Map()) {
    const norm3 = (s5) => (s5 ?? "").trim().replace(/\s+/g, " ").toLowerCase();
    const to = /* @__PURE__ */ new Map();
    const own = new Set(lines.flatMap((l) => l.kind === "dog" && dogs.has(l.id) ? [l.id] : []));
    for (const l of lines) {
      if (l.kind !== "dog" || dogs.has(l.id)) continue;
      let same2 = [...dogs.values()].filter((d) => !own.has(d.id) && norm3(d.name) === norm3(l.name) && d.letter.toUpperCase() === l.letter.toUpperCase());
      if (l.tell) {
        const exact = same2.filter((d) => norm3(d.tell) === norm3(l.tell));
        same2 = exact.length ? exact : same2.filter((d) => !d.tell);
      }
      if (same2.length === 1) to.set(l.id, same2[0].id);
    }
    const byDog = /* @__PURE__ */ new Map();
    for (const [seed, dog] of to) byDog.set(dog, [...byDog.get(dog) ?? [], seed]);
    const ask = [];
    for (const [dog, seeds] of byDog) {
      if (seeds.length < 2) continue;
      if (!which.has(dog)) ask.push({ dog, seeds });
      for (const s5 of seeds) if (which.get(dog) !== s5) to.delete(s5);
    }
    if (!to.size) return { lines, joined: 0, ask };
    const out = [];
    for (const l of lines) {
      if (l.kind === "dog" && to.has(l.id)) {
        const d = dogs.get(to.get(l.id));
        const more = { ...l.tell && !d.tell ? { tell: l.tell } : {}, ...d.archived && !l.archived ? { archived: false } : {}, ...l.usual ? { usual: l.usual } : {} };
        if (Object.keys(more).length) out.push({ ...makeLine({ kind: "dog-edit", dog: d.id, ...more }, now), id: l.id });
        continue;
      }
      if (l.kind === "face") {
        const d = dogs.get(to.get(l.dog) ?? "");
        if (d?.face && (d.faceFrom !== "card" || l.from === "card")) continue;
      }
      let s5 = JSON.stringify(l);
      for (const [from, into] of to) s5 = s5.split(`"${from}"`).join(`"${into}"`);
      const j = JSON.parse(s5);
      if ((l.kind === "face" || l.kind === "note" || l.kind === "own" || l.kind === "med" || l.kind === "dog-edit" && l.usual) && to.has(l.dog)) {
        const { id: _i, t: _t, n: _n, ...body } = j;
        const { t, n } = makeLine(body, now);
        j.t = t;
        j.n = n;
      }
      out.push(j);
    }
    return { lines: out, joined: to.size, ask };
  }

  // src/core/world.ts
  var label = (d) => `${d.name} ${d.letter}${d.tell ? ` (${d.tell})` : ""}`;
  function dtsToDrop(ids, w) {
    const live = /* @__PURE__ */ new Set();
    for (const v of w.visits.values()) {
      if (v.homeAt || v.stay !== "boarder") continue;
      const p = w.dogs.get(v.dog)?.dts?.photo;
      if (p) live.add(p);
    }
    return ids.filter((id) => id.startsWith("dts-") && !live.has(id));
  }
  function hereRank(d, w) {
    const v = w.visits.get(d.id);
    if (!v || v.homeAt) return 2;
    return v.stay === "daycare" ? 0 : 1;
  }
  var pairKey = (a, b) => a < b ? `${a}|${b}` : `${b}|${a}`;
  function replay(input, setup, today2) {
    const voided = new Set(input.filter((l) => l.kind === "void").map((l) => l.of));
    const lines = input.filter((l) => !voided.has(l.id) && l.kind !== "void" && dayOf(l.t) <= today2).sort(inOrder);
    const dogs = /* @__PURE__ */ new Map();
    const visits = /* @__PURE__ */ new Map();
    const runMarks = /* @__PURE__ */ new Map();
    const sides = new Map(setup.sides.map((s5) => [s5.name, { ...s5 }]));
    const enemies2 = /* @__PURE__ */ new Map();
    let mode;
    const said = /* @__PURE__ */ new Map();
    const says = (dog, by, stay2) => {
      if (!said.has(dog)) said.set(dog, /* @__PURE__ */ new Map());
      said.get(dog).set(by, stay2);
    };
    const roll = (day) => {
      for (const [id, v] of visits) {
        if (v.day >= day) continue;
        if (v.stay === "daycare" || v.homeAt) {
          visits.delete(id);
          continue;
        }
        const was = v.yard && v.yardAt ? { yard: v.yard, at: v.yardAt } : v.was;
        visits.set(id, { dog: id, day, stay: v.stay, group: v.group, inAt: v.inAt, run: v.run, runSince: v.runSince, ...was ? { was } : {}, arrive: v.arrive, depart: v.depart, services: v.services, tags: /* @__PURE__ */ new Set() });
      }
    };
    const open = (dog, t, stay2, group) => {
      const d = dogs.get(dog);
      if (!d) return void 0;
      delete d.archived;
      let v = visits.get(dog);
      if (!v || v.homeAt) {
        const s5 = stay2 ?? d.lastStay ?? "daycare";
        v = { dog, day: dayOf(t), stay: s5, group: group ?? s5 === "daycare", inAt: t, tags: /* @__PURE__ */ new Set() };
        visits.set(dog, v);
        if (!d.visits.includes(v.day)) d.visits.push(v.day);
      }
      if (stay2) {
        v.stay = stay2;
        d.lastStay = stay2;
        says(dog, v.inAt, stay2);
      }
      if (group !== void 0) v.group = group;
      return v;
    };
    for (const l of lines) {
      roll(dayOf(l.t));
      switch (l.kind) {
        case "dog":
          dogs.set(l.id, { id: l.id, name: l.name, letter: l.letter, tell: l.tell, ...l.archived ? { archived: l.archived } : {}, ...l.species ? { species: l.species } : {}, card: null, visits: [] });
          if (l.usual) says(l.id, `file ${l.usual}`, l.usual);
          break;
        case "dog-edit": {
          const d = dogs.get(l.dog);
          if (d) {
            if (l.name) d.name = l.name;
            if (l.letter) d.letter = l.letter;
            if (l.tell !== void 0) d.tell = l.tell || void 0;
            if (l.archived === false) delete d.archived;
            if (l.species) d.species = l.species;
          }
          if (d && l.set) said.delete(l.dog);
          if (d && l.usual) says(l.dog, `file ${l.usual}`, l.usual);
          break;
        }
        case "in":
          open(l.dog, l.t, l.stay, l.group);
          break;
        case "board": {
          const v = open(l.dog, l.t, "boarder");
          if (!v) break;
          v.arrive = l.arrive;
          v.depart = l.depart;
          v.services = l.services || void 0;
          break;
        }
        case "place": {
          const v = open(l.dog, l.t);
          if (!v) break;
          v.run = l.run;
          v.runSince = l.t;
          const d = dogs.get(l.dog);
          d.lastRun = { run: l.run, day: dayOf(l.t) };
          const m = runMarks.get(l.run);
          if (m) {
            d.card = m;
            runMarks.delete(l.run);
          }
          break;
        }
        case "own": {
          const d = dogs.get(l.dog);
          if (d) d.ownRun = l.run || void 0;
          break;
        }
        case "yard": {
          const v = open(l.dog, l.t, void 0, true);
          if (v) {
            v.yard = l.yard;
            v.yardAt = l.t;
            delete v.was;
            v.group = true;
            dogs.get(l.dog).lastYard = l.yard;
          }
          break;
        }
        case "pulled": {
          const v = visits.get(l.dog);
          if (v) v.pulled = { at: l.t, ...l.to ? { to: l.to } : {} };
          break;
        }
        case "returned": {
          const v = visits.get(l.dog);
          if (v) v.pulled = void 0;
          break;
        }
        case "home": {
          const v = visits.get(l.dog);
          if (v) v.homeAt = l.t;
          break;
        }
        case "tag": {
          const v = visits.get(l.dog);
          if (v) {
            if (l.on) v.tags.add(l.tag);
            else v.tags.delete(l.tag);
          }
          break;
        }
        case "mark":
          if (l.dog) {
            const d = dogs.get(l.dog);
            if (d) d.card = l.card;
          } else if (l.run) {
            if (l.card) runMarks.set(l.run, l.card);
            else runMarks.delete(l.run);
          }
          break;
        case "note": {
          if (l.keep === "always") {
            const d = dogs.get(l.dog);
            if (d) d.always = l.text || void 0;
          } else if (l.keep === "office") {
            const d = dogs.get(l.dog);
            if (!d) break;
            const all = [...(d.office ?? []).filter((o) => o.year !== l.year), ...l.text ? [{ year: l.year, text: l.text }] : []].sort((a, b) => b.year - a.year);
            if (all.length) d.office = all;
            else delete d.office;
          } else {
            const v = visits.get(l.dog);
            if (v) v.today = l.text || void 0;
          }
          break;
        }
        case "med": {
          const d = dogs.get(l.dog);
          if (d && l.day >= (d.med?.day ?? "")) d.med = { day: l.day, rows: l.rows, ...l.part ? { part: l.part } : {} };
          break;
        }
        case "dts": {
          const d = dogs.get(l.dog);
          if (d && l.day >= (d.dts?.day ?? "")) d.dts = { day: l.day, photo: l.photo };
          break;
        }
        case "items": {
          const d = dogs.get(l.dog);
          if (d) d.items = l.items.length ? l.items : void 0;
          break;
        }
        case "enemy":
          if (l.on) {
            if (l.from !== "office" || !enemies2.has(pairKey(l.a, l.b))) enemies2.set(pairKey(l.a, l.b), { a: l.a, b: l.b, from: l.from });
          } else enemies2.delete(pairKey(l.a, l.b));
          break;
        case "face": {
          const d = dogs.get(l.dog);
          if (d && l.from === "card") {
            if (!d.face) {
              d.face = l.photo;
              d.faceFrom = "card";
            }
          } else if (d) {
            d.face = l.photo;
            delete d.faceFrom;
          }
          break;
        }
        case "side":
          sides.set(l.name, l.count === void 0 ? { name: l.name } : { name: l.name, count: l.count });
          break;
        case "daymode":
          mode = { day: dayOf(l.t), mode: l.mode };
          break;
      }
    }
    for (const [id, by] of said) dogs.get(id).usual = [...by.values()].includes("daycare") ? "daycare" : "boarder";
    for (const d of dogs.values()) if (d.med && !d.med.rows.length) delete d.med;
    roll(today2);
    return {
      day: today2,
      dogs,
      visits,
      runMarks,
      sides: [...sides.values()],
      enemies: [...enemies2.values()],
      mode: mode && mode.day === today2 ? mode.mode : "outside"
    };
  }

  // src/core/same.ts
  var norm = (s5) => s5.trim().replace(/\s+/g, " ").toLowerCase();
  var twinsOf = (w, id, name, letter) => [...w.dogs.values()].filter((d) => d.id !== id && norm(d.name) === norm(name) && d.letter.toUpperCase() === letter.trim().toUpperCase());
  function folded(lines, voided) {
    const live = new Set(lines.filter((l) => l.kind === "dog" && !voided.has(l.id)).map((l) => l.id));
    const to = /* @__PURE__ */ new Map();
    const end = (id) => {
      let d = id;
      while (to.has(d)) d = to.get(d);
      return d;
    };
    for (const l of lines.filter((x) => x.kind === "same" && !voided.has(x.id)).sort(inOrder)) {
      if (!live.has(l.dog) || !live.has(l.as)) continue;
      const a = end(l.dog), b = end(l.as);
      if (a !== b) to.set(a, b);
    }
    return new Map([...to.keys()].map((id) => [id, end(id)]));
  }
  function joinSame(lines) {
    if (!lines.some((l) => l.kind === "same")) return lines;
    const voided = new Set(lines.flatMap((l) => l.kind === "void" ? [l.of] : []));
    const to = folded(lines, voided);
    if (!to.size) return lines;
    const kept = new Set(to.values());
    const is = (id) => to.get(id) ?? id;
    const entries = /* @__PURE__ */ new Map();
    const faces = /* @__PURE__ */ new Map();
    for (const l of lines) {
      if (voided.has(l.id)) continue;
      if (l.kind === "dog" && kept.has(is(l.id))) entries.set(is(l.id), [...entries.get(is(l.id)) ?? [], l]);
      if (l.kind === "face" && kept.has(l.dog) && faces.get(l.dog) !== "own") faces.set(l.dog, l.from === "card" ? "card" : "own");
    }
    const made2 = (l) => {
      const all = [...entries.get(l.id)].sort(inOrder);
      const uses = all.map((e) => e.usual).filter(Boolean);
      const { n: _n, archived, usual: _u, ...rest } = l;
      return {
        ...rest,
        t: all[0].t,
        ...all[0].n === void 0 ? {} : { n: all[0].n },
        ...archived && all.every((e) => e.archived) ? { archived } : {},
        ...uses.length ? { usual: uses.includes("daycare") ? "daycare" : "boarder" } : {}
      };
    };
    const out = [];
    for (const l of lines) {
      if (voided.has(l.id)) {
        out.push(l);
        continue;
      }
      switch (l.kind) {
        case "same":
          break;
        case "dog":
          if (!to.has(l.id)) out.push(kept.has(l.id) ? made2(l) : l);
          break;
        case "dog-edit": {
          if (!to.has(l.dog)) {
            out.push(l);
            break;
          }
          const { name: _n, letter: _l, tell: _t, set: _s, ...rest } = l;
          if (rest.usual || rest.archived === false) out.push({ ...rest, dog: is(l.dog) });
          break;
        }
        case "face": {
          const has = to.has(l.dog) ? faces.get(is(l.dog)) : void 0;
          if (has === "own" || has === "card" && l.from === "card") break;
          out.push(to.has(l.dog) ? { ...l, dog: is(l.dog) } : l);
          break;
        }
        case "enemy":
          if (is(l.a) !== is(l.b)) out.push({ ...l, a: is(l.a), b: is(l.b) });
          break;
        case "roster": {
          const rows = /* @__PURE__ */ new Map();
          for (const r of l.rows) {
            const dog = is(r.dog);
            rows.set(dog, { ...r, ...rows.get(dog), dog });
          }
          out.push({ ...l, rows: [...rows.values()] });
          break;
        }
        case "ppslist":
          out.push({ ...l, rows: l.rows.map((r) => ({ ...r, dogs: [...new Set(r.dogs.map(is))] })) });
          break;
        case "pps": {
          const dog = is(l.dog);
          const { with: also, ...rest } = l;
          const others = [...new Set((also ?? []).map(is))].filter((d) => d !== dog);
          out.push({ ...rest, dog, ...others.length ? { with: others } : {} });
          break;
        }
        default:
          out.push("dog" in l && l.dog && to.has(l.dog) ? { ...l, dog: is(l.dog) } : l);
      }
    }
    return out;
  }
  var STRENGTH = (c) => c === "red" ? 2 : c === "yellow" ? 1 : 0;
  var both = (a, b) => a && b && norm(a) !== norm(b) ? `${a.replace(/[.\s]+$/, "")}. ${b}` : a || b;
  function combineBodies(log, setup, day, from, into, tell) {
    const was = replay(joinSame(log), setup, day);
    const a = was.dogs.get(into), b = was.dogs.get(from);
    if (!a || !b || a === b) return [];
    const same2 = { kind: "same", dog: from, as: into };
    const now = replay(joinSame([...log, makeLine(same2)]), setup, day);
    const d = now.dogs.get(into);
    const out = [same2];
    const tells = a.tell || tell || b.tell;
    if (tells && tells !== d.tell) out.push({ kind: "dog-edit", dog: into, tell: tells });
    const card = STRENGTH(b.card) > STRENGTH(a.card) ? b.card : a.card;
    if (STRENGTH(card) > STRENGTH(d.card)) out.push({ kind: "mark", dog: into, card });
    const always = both(a.always, b.always);
    if (always && always !== d.always) out.push({ kind: "note", dog: into, keep: "always", text: always });
    for (const o of a.office ?? []) {
      const text = both(o.text, b.office?.find((x) => x.year === o.year)?.text);
      if (text !== d.office?.find((x) => x.year === o.year)?.text) out.push({ kind: "note", dog: into, keep: "office", year: o.year, text });
    }
    const own = a.ownRun ?? b.ownRun;
    if (own && own !== d.ownRun) out.push({ kind: "own", dog: into, run: own });
    const visits = [was.visits.get(into), was.visits.get(from)].flatMap((v2) => v2 ? [v2] : []);
    const here = visits.filter((v2) => !v2.homeAt);
    const v = here[0];
    if (!v) return out;
    const m = now.visits.get(into);
    const cur = m && !m.homeAt ? m : void 0;
    if (!cur || cur.stay !== v.stay || cur.group !== v.group) out.push({ kind: "in", dog: into, stay: v.stay, group: v.group });
    const st = v.stay === "boarder" ? here.find((x) => x.arrive && x.depart) : void 0;
    if (st && (cur?.arrive !== st.arrive || cur?.depart !== st.depart || cur?.services !== st.services)) out.push({ kind: "board", dog: into, arrive: st.arrive, depart: st.depart, ...st.services ? { services: st.services } : {} });
    const run = here.find((x) => x.run)?.run;
    if (run && run !== cur?.run) out.push({ kind: "place", dog: into, run });
    const yard = here.find((x) => x.yard && x.yardAt?.startsWith(day))?.yard;
    if (yard && yard !== cur?.yard) out.push({ kind: "yard", dog: into, yard });
    if (v.pulled && !cur?.pulled) out.push({ kind: "pulled", dog: into, ...v.pulled.to ? { to: v.pulled.to } : {} });
    if (!v.pulled && cur?.pulled) out.push({ kind: "returned", dog: into });
    for (const tag of ["lunch", "half"]) if (visits.some((x) => x.tags.has(tag)) && !cur?.tags.has(tag)) out.push({ kind: "tag", dog: into, tag, on: true });
    const note2 = both(visits[0]?.today, visits[1]?.today);
    if (note2 && note2 !== cur?.today) out.push({ kind: "note", dog: into, keep: "today", text: note2 });
    return out;
  }

  // src/core/setup.ts
  var EMPTY_SETUP = { v: 1, sides: [], yards: [] };
  var isObj = (x) => !!x && typeof x === "object" && !Array.isArray(x);
  var isTime = (s5) => typeof s5 === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(s5);
  var isStr = (s5) => typeof s5 === "string" && s5.trim().length > 0;
  var isNum = (n) => typeof n === "number" && Number.isFinite(n);
  function parseSetup(x) {
    if (typeof x === "string") {
      try {
        x = JSON.parse(x);
      } catch {
        return { ok: false, why: "Not a setup file" };
      }
    }
    if (!isObj(x)) return { ok: false, why: "Not a setup file" };
    if (x.v !== 1) return { ok: false, why: "Unknown setup version" };
    if (!Array.isArray(x.sides) || !Array.isArray(x.yards)) return { ok: false, why: "Sides or yards missing" };
    for (const s5 of x.sides) {
      if (!isObj(s5) || !isStr(s5.name)) return { ok: false, why: "A side has no name" };
      if (s5.count !== void 0 && !(isNum(s5.count) && s5.count > 0)) return { ok: false, why: `Side ${s5.name}: bad run count` };
    }
    const ids = /* @__PURE__ */ new Set();
    for (const y of x.yards) {
      if (!isObj(y) || !isStr(y.id) || !isStr(y.name)) return { ok: false, why: "A yard has no id or name" };
      if (y.set !== "outdoor" && y.set !== "indoor") return { ok: false, why: `Yard ${y.name}: outdoor or indoor?` };
      if (y.size !== void 0 && y.size !== "small" && y.size !== "big") return { ok: false, why: `Yard ${y.name}: bad size` };
      if (y.retired !== void 0 && y.retired !== true) return { ok: false, why: `Yard ${y.name}: bad retired` };
      if (ids.has(y.id)) return { ok: false, why: `Yard id ${y.id} twice` };
      ids.add(y.id);
    }
    if (x.schedule !== void 0) {
      const s5 = x.schedule;
      const times = isObj(s5) && isObj(s5.end) ? [s5.out, ...s5.lunch ?? [], s5.half, ...s5.end.outside ?? [], ...s5.end.inside ?? [], s5.end.saturday] : [];
      if (times.length !== 9 || !times.every(isTime)) return { ok: false, why: "Schedule times must be like 08:15" };
    }
    if (x.map !== void 0) {
      if (!Array.isArray(x.map) || !x.map.every((r) => isObj(r) && isStr(r.side) && isNum(r.first) && isNum(r.count) && isNum(r.x) && isNum(r.y) && isNum(r.w) && (r.face === "n" || r.face === "s")))
        return { ok: false, why: "Run map rows are not right" };
    }
    if (x.mapChecked !== void 0 && typeof x.mapChecked !== "boolean") return { ok: false, why: "mapChecked must be true or false" };
    if (x.noDogs !== void 0) {
      if (!isObj(x.noDogs)) return { ok: false, why: "Runs not for dogs are not right" };
      for (const [run, why] of Object.entries(x.noDogs)) {
        const [side, n] = run.split(" "), s5 = x.sides.find((sd) => sd.name === side);
        if (normRun(run) !== run || !s5 || s5.count && !(Number(n) >= 1 && Number(n) <= s5.count)) return { ok: false, why: `Not for dogs: no run "${run.slice(0, 20)}"` };
        if (!isStr(why)) return { ok: false, why: `Not for dogs: ${run} has no reason` };
      }
    }
    if (x.floors !== void 0) {
      if (!Array.isArray(x.floors)) return { ok: false, why: "Floors are not right" };
      const fids = /* @__PURE__ */ new Set();
      for (const f of x.floors) {
        if (!isObj(f) || !isStr(f.id) || !isStr(f.name) || !Array.isArray(f.rooms) || !f.rooms.length) return { ok: false, why: "A floor has no id, name or rooms" };
        if (fids.has(f.id)) return { ok: false, why: `Floor id ${f.id} twice` };
        if (f.note !== void 0 && typeof f.note !== "string") return { ok: false, why: `Floor ${f.name}: the note is not text` };
        fids.add(f.id);
        const roomOk = (r) => isObj(r) && isNum(r.x) && isNum(r.y) && isNum(r.w) && isNum(r.h) && r.w > 0 && r.h > 0 && typeof r.label === "string" && (r.sides === void 0 || Array.isArray(r.sides) && r.sides.length > 0 && r.sides.every(isStr)) && (r.yard === void 0 || ids.has(r.yard));
        if (!f.rooms.every(roomOk)) return { ok: false, why: `Floor ${f.name}: a room is not right` };
      }
    }
    return { ok: true, setup: x };
  }

  // src/core/expected.ts
  var dow = (day) => (/* @__PURE__ */ new Date(`${day}T12:00:00`)).getDay();
  var daysBetween = (a, b) => Math.round((Date.parse(`${b}T12:00:00`) - Date.parse(`${a}T12:00:00`)) / 864e5);
  function expectedToday(lines, w, today2) {
    const wd = dow(today2);
    const worked = [...new Set(lines.map((l) => dayOf(l.t)))].filter((d) => d < today2 && dow(d) === wd).sort().slice(-4);
    const out = [];
    for (const d of w.dogs.values()) {
      if (w.visits.has(d.id)) continue;
      if (d.visits.filter((v) => worked.includes(v)).length >= 2) out.push(d.id);
    }
    return out;
  }
  function weeksAway(w, dog, today2) {
    const d = w.dogs.get(dog);
    const before = d?.visits.filter((v) => v < today2).sort().at(-1);
    if (!before) return null;
    const weeks = Math.floor(daysBetween(before, today2) / 7);
    return weeks >= 3 ? weeks : null;
  }

  // src/core/cardread.ts
  var STOP = /* @__PURE__ */ new Set([
    "placement",
    "yard",
    "friends",
    "enemies",
    "behavior",
    "behaviour",
    "notes",
    "special",
    "services",
    "initials",
    "noon",
    "ground",
    "cleaner",
    "bigs",
    "smalls",
    "either",
    "staples",
    "room",
    "pps"
  ]);
  var TITLE = /^[A-Z][a-z]+(?:[A-Z][a-z]+)?$/;
  function word(raw) {
    const w = raw.replace(/^[^A-Za-z]+|[^A-Za-z]+$/g, "");
    return TITLE.test(w) && !STOP.has(w.toLowerCase()) ? w : null;
  }
  function nearlySame(a, b) {
    if (a === b) return true;
    if (Math.abs(a.length - b.length) > 1) return false;
    let i = 0;
    while (i < a.length && i < b.length && a[i] === b[i]) i++;
    const tailA = a.slice(i + 1), tailB = b.slice(i + 1);
    return tailA === tailB || a.slice(i + 1) === b.slice(i) || a.slice(i) === b.slice(i + 1);
  }
  function namePair(text) {
    for (const line of text.split(/\r?\n/)) {
      const raw = line.split(/\s+/).filter(Boolean);
      const pairs = [];
      for (let i = 0; i + 1 < raw.length; i++) {
        if (/[,;:./]$/.test(raw[i])) continue;
        const a2 = word(raw[i]), b2 = word(raw[i + 1]);
        if (a2 && b2) pairs.push([a2, b2]);
      }
      const [a, b] = pairs.find(([x, y]) => x.length >= 3 && y.length >= 3) ?? pairs[0] ?? [];
      if (a && b) return { name: a, letter: b[0] };
    }
    return null;
  }
  function matchDog(name, letter, dogs) {
    const n = name.toLowerCase();
    const close2 = (other) => {
      const m = other.toLowerCase();
      return m.length >= 4 ? nearlySame(m, n) : m === n;
    };
    return [...dogs].filter((d) => d.letter.toUpperCase() === letter.toUpperCase() && close2(d.name)).sort((a, b) => Number(b.name.toLowerCase() === n) - Number(a.name.toLowerCase() === n) || a.name.localeCompare(b.name)).map((d) => d.id);
  }
  function readCard(text, dogs) {
    const got = namePair(text);
    if (!got) return { dogs: [] };
    return { name: got.name, letter: got.letter, dogs: matchDog(got.name, got.letter, dogs) };
  }
  var NAMEISH = /^[A-Z][A-Za-z'’-]*$/;
  var STROKES = /^[Iil1|]+$/;
  var LOOKALIKE = "cosuvwxz";
  var nameish = (raw) => {
    let w = raw.replace(/^[^A-Za-z]+|[^A-Za-z]+$/g, "");
    let small = false;
    if (w.length < 2 || STROKES.test(w)) return null;
    if (w[0] === "l") {
      w = "I" + w.slice(1);
      small = true;
    } else if (LOOKALIKE.includes(w[0])) {
      w = w[0].toUpperCase() + w.slice(1);
      small = true;
    }
    return NAMEISH.test(w) && /[a-z]/.test(w) ? { w, small } : null;
  };
  function readMiniCard(text) {
    const lines = text.split(/\r?\n/).map((l) => {
      const raw = l.split(/\s+/).filter((t) => /[A-Za-z]/.test(t));
      const ws = raw.map(nameish).filter((w) => !!w);
      const keep = ws.some((x) => x.w.length >= 3) ? ws.filter((x) => x.w.length >= 3) : ws;
      const fam = ws.find((x) => x.w.length >= 3);
      const first = raw.length ? nameish(raw[0]) : null;
      const lead = !fam ? null : !fam.small ? fam.w : first?.w === fam.w ? fam.w : null;
      return { ws: keep, tokens: raw.length, lead };
    }).filter((l) => l.ws.length);
    if (lines.flatMap((l) => l.ws).filter((x) => x.w.length >= 3 && !x.small).length > 4) return null;
    const strong = (i) => lines[i].ws.some((x) => x.w.length >= 3);
    const plain = (i) => !lines[i].ws.slice(0, -1).some((x) => x.small) && !lines[i].ws[0].small;
    let at = 0;
    while (at < lines.length && !(strong(at) && plain(at))) at++;
    if (at >= lines.length) return null;
    const name = lines[at].ws.map((x) => x.w);
    let next = at + 1;
    while (next < lines.length && !strong(next)) next++;
    if (next < lines.length) {
      const fam = lines[next].lead;
      return name.length <= 2 && fam && !lines[at].ws.some((x) => x.small) ? { name: name.join(" "), letter: fam[0] } : null;
    }
    const above = lines[at - 1];
    if (above && above.tokens === 1 && above.ws.length === 1 && !above.ws[0].small && name.length === 1) {
      const fam = lines[at].lead;
      return fam ? { name: above.ws[0].w, letter: fam[0] } : null;
    }
    const one = lines[at].ws;
    if (one.length < 2 || one.length > 3) return null;
    return { name: name.slice(0, -1).join(" "), letter: one[one.length - 1].w[0] };
  }

  // src/core/me.ts
  var COUNTS = [
    { key: "pps", label: "PPS" },
    { key: "dts", label: "DTS marks" },
    { key: "fed", label: "Dogs fed" },
    { key: "water", label: "Water bowls" },
    { key: "noon", label: "Noon walks" },
    { key: "evening", label: "Evening walks" },
    { key: "extra", label: "Extra walks" },
    { key: "dcout", label: "Daycare out" },
    { key: "dcin", label: "Daycare in" },
    { key: "lunch", label: "Lunch and break" },
    { key: "checkin", label: "Check-ins" },
    { key: "litter", label: "Litter checks" },
    { key: "items", label: "Items checked" }
  ];
  var BOXES = [
    { key: "day", label: "Through the day" },
    { key: "learned", label: "What I learned" },
    { key: "ask", label: "Ask next time" },
    { key: "unfinished", label: "Not finished (lead told?)" }
  ];
  var openPpsOf = (pps3, dog) => pps3.findLast((r) => !r.end && (r.dog === dog || !!r.with?.includes(dog)));
  function ppsFix(row, which, at) {
    if (which === "end") return [{ kind: "void", of: row.endId }, { kind: "pps", what: "end", dog: row.dog, at }];
    return [
      { kind: "void", of: row.startId },
      { kind: "pps", what: "start", dog: row.dog, ...row.with?.length ? { with: row.with } : {}, ...row.run ? { run: row.run } : {}, ...row.where ? { where: row.where } : {}, at }
    ];
  }
  var ME = /* @__PURE__ */ new Set(["shift", "daynums", "count", "pps", "yardtime", "shiftnote"]);
  var ms = (s5) => Date.parse(s5);
  var byWhen = (a, b) => ms(when(a)) - ms(when(b)) || inOrder(a, b);
  function voidedIds(lines) {
    const voided = /* @__PURE__ */ new Set();
    const vs = lines.filter((l) => l.kind === "void").sort(inOrder).reverse();
    for (const v of vs) if (!voided.has(v.id)) voided.add(v.of);
    return voided;
  }
  function myDay(lines, day, now) {
    const voided = voidedIds(lines);
    const mine = lines.filter((l) => ME.has(l.kind) && !voided.has(l.id)).sort(byWhen);
    const counts = Object.fromEntries(COUNTS.map((c) => [c.key, { n: 0, am: 0, pm: 0 }]));
    const out = { day, counts, pps: [], ppsTotal: 0, yards: [], yardMins: {}, yardTotal: 0, notes: [] };
    let lastEarlier;
    for (const l of mine) {
      const w = when(l);
      const d = dayOf(w);
      if (d < day && l.kind === "shift") lastEarlier = l;
      if (d !== day) continue;
      switch (l.kind) {
        case "shift":
          if (l.what === "start") {
            if (!out.start) out.start = { at: w, id: l.id };
            out.end = void 0;
          } else out.end = { at: w, id: l.id, ...l.feel ? { feel: l.feel } : {} };
          break;
        case "daynums": {
          const n = {};
          for (const k of ["boarders", "group", "pps", "staff"]) if (typeof l[k] === "number") n[k] = l[k];
          if (l.ward) n.ward = l.ward;
          out.nums = n;
          out.numsId = l.id;
          break;
        }
        case "count": {
          const c = counts[l.what];
          if (!c) break;
          c.n++;
          if (Number(w.slice(11, 13)) < 12) c.am++;
          else c.pm++;
          c.last = l.id;
          break;
        }
        case "pps":
          if (l.what === "start") {
            if (!openPpsOf(out.pps, l.dog)) out.pps.push({ dog: l.dog, ...l.with?.length ? { with: l.with } : {}, run: l.run, where: l.where, start: w, startId: l.id });
          } else {
            const r = openPpsOf(out.pps, l.dog);
            if (r) {
              r.end = w;
              r.endId = l.id;
            }
          }
          break;
        case "yardtime": {
          const last = out.yards.at(-1);
          const open = last && !last.to ? last : void 0;
          if (l.what === "start") {
            if (open) open.to = w;
            out.yards.push({ yard: l.yard, from: w, fromId: l.id });
          } else if (open && open.yard === l.yard) {
            open.to = w;
            open.toId = l.id;
          }
          break;
        }
        case "shiftnote":
          out.notes.push({ box: l.box, text: l.text, at: w, id: l.id });
          break;
      }
    }
    if (lastEarlier?.kind === "shift" && lastEarlier.what === "start") out.unended = { day: dayOf(when(lastEarlier)), at: when(lastEarlier), id: lastEarlier.id };
    out.ppsTotal = out.pps.filter((r) => r.end).length + counts.pps.n;
    const isToday = dayOf(stamp(now)) === day;
    for (const s5 of out.yards) {
      const end = s5.to ? ms(s5.to) : isToday ? now.getTime() : ms(s5.from);
      const m = Math.max(0, Math.round((end - ms(s5.from)) / 6e4));
      out.yardMins[s5.yard] = (out.yardMins[s5.yard] ?? 0) + m;
      out.yardTotal += m;
    }
    return out;
  }
  function allTime(lines, now) {
    const voided = voidedIds(lines);
    const days = [...new Set(lines.filter((l) => ME.has(l.kind) && !voided.has(l.id)).map((l) => dayOf(when(l))))].sort();
    const counts = Object.fromEntries(COUNTS.map((c) => [c.key, 0]));
    const out = { shifts: 0, minutes: 0, activeDays: days.length, since: void 0, pps: 0, pulled: 0, counts, yardMinutes: 0 };
    const shifts = lines.filter((l) => l.kind === "shift" && !voided.has(l.id)).sort(byWhen);
    let openAt;
    for (const l of shifts) {
      if (l.what === "start") openAt = when(l);
      else if (openAt !== void 0) {
        out.shifts++;
        out.minutes += Math.max(0, Math.round((ms(when(l)) - ms(openAt)) / 6e4));
        openAt = void 0;
      }
    }
    const firstStart = shifts.find((l) => l.what === "start");
    out.since = firstStart ? dayOf(when(firstStart)) : days[0];
    for (const day of days) {
      const d = myDay(lines, day, now);
      out.pps += d.ppsTotal;
      out.yardMinutes += d.yardTotal;
      for (const c of COUNTS) out.counts[c.key] += d.counts[c.key].n;
    }
    out.pulled = lines.filter((l) => l.kind === "pulled" && !voided.has(l.id)).length;
    return out;
  }
  function parseClock(s5, now, day, near2) {
    const m = s5.trim().toLowerCase().replace(/[\s.]+/g, "").match(/^(\d{1,2})(?::?(\d{2}))?(am?|pm?)?$/);
    if (!m) return null;
    let h2 = Number(m[1]);
    const mi = m[2] ? Number(m[2]) : 0;
    const ap = m[3]?.[0];
    if (h2 > 23 || mi > 59) return null;
    if (ap) {
      if (h2 < 1 || h2 > 12) return null;
      h2 = h2 % 12 + (ap === "p" ? 12 : 0);
    }
    const today2 = dayOf(stamp(now));
    const d = day ?? today2;
    if (d > today2) return null;
    const [y, mo, dd] = d.split("-").map(Number);
    const mk = (hh) => new Date(y, mo - 1, dd, hh, mi);
    const hours2 = ap || h2 === 0 || h2 >= 12 ? [h2] : [h2, h2 + 12];
    const ok = hours2.map(mk).filter((x) => d < today2 || x.getTime() <= now.getTime());
    if (!ok.length) return null;
    if (near2) {
      const n = ms(near2);
      return stamp(ok.reduce((a, b) => Math.abs(b.getTime() - n) < Math.abs(a.getTime() - n) ? b : a));
    }
    return stamp(ok[ok.length - 1]);
  }
  function clash(yards2, s5, from, to) {
    return yards2.find((y) => y.fromId !== s5.fromId && ms(y.from) < ms(to) && ms(from) < (y.to ? ms(y.to) : Infinity));
  }
  var hm = (mins3) => `${Math.floor(mins3 / 60)}:${String(Math.round(mins3) % 60).padStart(2, "0")}`;
  var hours = (m) => String(Math.round(m / 60 * 10) / 10);
  function dayHint(n) {
    const out = [];
    if (n.boarders !== void 0 && n.group !== void 0) {
      const k = Math.max(0, n.boarders - n.group);
      out.push(`${k} not in group play, so ${k} noon walks (some may be leads only).`);
    }
    if (n.pps) {
      const a = n.pps * 15, b = n.pps * 20;
      out.push(a < 60 ? `${a} to ${b} minutes of PPS.` : `${hours(a)} to ${hours(b)} hours of PPS.`);
    }
    return out;
  }
  var ROSTER_DAYS = 30;
  var ROSTER_KEEP = [7, 30, 90, 0];
  function daysBefore(day, n) {
    const [y, m, d] = day.split("-").map(Number);
    return new Date(Date.UTC(y, m - 1, d - n)).toISOString().slice(0, 10);
  }
  function cardsToDrop(ids, day, inclusive, rosterDays = ROSTER_DAYS) {
    const old = daysBefore(day, rosterDays);
    return ids.filter((id) => {
      const m = id.match(/^(card|sheet|pps)-(\d{4}-\d{2}-\d{2})-/);
      if (!m) return false;
      if (m[1] === "sheet") return rosterDays > 0 && m[2] <= old;
      return inclusive ? m[2] <= day : m[2] < day;
    });
  }

  // src/core/forms.ts
  var LIKE = { S: "5", s: "5", "\xA7": "5", O: "0", o: "0", I: "1", l: "1", B: "8" };
  var N = String.raw`([\dSs§OoIlB]{1,3})(?![A-Za-z0-9])`;
  var TOTALS = new RegExp(String.raw`A[a-z]{2,4}ing\s*${N}\s*\/\s*${N}.{0,40}?Leaving\s*${N}\s*\/\s*${N}.{0,60}?Here\s*${N}.{0,90}?Staying\s*Night\s*${N}`);
  var digits = (t) => Number([...t].map((c) => LIKE[c] ?? c).join(""));
  function readTotals(text) {
    const m = text.replace(/\s+/g, " ").match(TOTALS);
    if (!m) return null;
    const [a1, a2, l1, l2, here, staying] = m.slice(1).map(digits);
    if (a1 !== a2 || l1 !== l2 || here + a1 - l1 !== staying) return null;
    return { arriving: a1, leaving: l1, here, staying };
  }
  var FORM = /* @__PURE__ */ new Set([
    ...STOP,
    "dog",
    "dogs",
    "name",
    "boarding",
    "full",
    "half",
    "day",
    "lunch",
    "enemies",
    "medical",
    "concerns",
    "date",
    "attendant",
    "total",
    "counts",
    "harness",
    "walk",
    "only",
    "caution",
    "senior",
    "break",
    "daycare",
    "page"
  ]);
  var TITLE2 = /^[A-Z][a-z]+(?:[A-Z][a-z]+)?$/;
  var clean = (t) => t.replace(/^[^A-Za-z0-9]+|[^A-Za-z0-9]+$/g, "");
  var letters = (t) => (t.match(/[A-Za-z]/g) ?? []).length;
  var initial = (t) => /^[A-Z]$/.test(clean(t)) ? clean(t) : null;
  function runOn(tokens, sides) {
    const side = (s5) => sides.size ? sides.has(s5) : /^[A-Z]{1,3}$/.test(s5);
    for (let i = 0; i < tokens.length; i++) {
      const t = clean(tokens[i]);
      const glued = t.match(/^([A-Z]{1,3})(\d{1,2})$/);
      if (glued && side(glued[1])) return `${glued[1]} ${Number(glued[2])}`;
      const next = clean(tokens[i + 1] ?? "");
      if (side(t) && /^\d{1,2}$/.test(next)) return `${t} ${Number(next)}`;
    }
    return void 0;
  }
  var NAME_COLUMN = 0.15;
  function readRoster(input, dogs, sides) {
    const known = [...dogs];
    const sideSet = new Set(sides.map((s5) => s5.toUpperCase()));
    const lines = typeof input === "string" ? input.split(/\r?\n/).map((text) => ({ text, x: 0 })) : input;
    const found = [];
    for (const { text, x } of lines) {
      const tokens = text.split(/\s+/).filter(Boolean);
      const at = tokens.findIndex((t) => letters(t) >= 2);
      if (at < 0) continue;
      const first = clean(tokens[at]);
      if (!TITLE2.test(first) || FORM.has(first.toLowerCase()) || /[,;]$/.test(tokens[at])) continue;
      const t1 = tokens[at + 1] ?? "", t2 = tokens[at + 2] ?? "", t3 = clean(tokens[at + 3] ?? "");
      let name = first, letter = null, rest = at + 2, mark2 = t1;
      if (initial(t1)) letter = initial(t1);
      else if (TITLE2.test(clean(t1)) && !FORM.has(clean(t1).toLowerCase()) && initial(t2) && !/^\d{1,2}$/.test(t3)) {
        name = `${first} ${clean(t1)}`;
        letter = initial(t2);
        rest = at + 3;
        mark2 = t2;
      }
      if (!letter || /[,;]$/.test(mark2)) continue;
      if (found.some((r) => r.name === name && r.letter === letter)) continue;
      const run = runOn(tokens.slice(rest), sideSet);
      found.push({ name, letter, ...run ? { run } : {}, dogs: matchDog(name, letter, known), x });
    }
    const left = Math.min(...found.map((r) => r.x));
    return found.filter((r) => r.x <= left + NAME_COLUMN).map(({ x: _, ...r }) => r);
  }
  var NAME = /^([A-Z][a-z'’]+(?:[A-Z][a-z]+)?(?: [A-Z][a-z]+)?) ?([A-Z])\.?$|^([A-Z]{2,3}) ([A-Z])\.?$/;
  var WHOLE = /^([A-Z][a-z'’]+) ([A-Z])[a-z'’]+$/;
  var FOOT = /^\W*(?:date|attendant)\b/i;
  function nameIn(text) {
    for (const part of text.split(" / ")) {
      const t = part.trim().replace(/^[^A-Za-z]+/, "").replace(/\s+/g, " "), m = t.match(NAME) ?? t.match(WHOLE);
      if (m && !m[1]?.split(" ").some((w) => FORM.has(w.toLowerCase()))) return { name: m[1] ?? m[3], letter: m[2] ?? m[4] };
    }
    return null;
  }
  function most(xs, key) {
    const by = /* @__PURE__ */ new Map();
    for (const x of xs) {
      const k = key(x), e = by.get(k);
      if (e) e.n++;
      else by.set(k, { x, n: 1 });
    }
    return [...by.values()].sort((a, b) => b.n - a.n)[0] ?? null;
  }
  function boxRun(texts, sides) {
    const long = [...sides].sort((a, b) => b.length - a.length);
    return most(texts.flatMap((t) => {
      const s5 = t.replace(/[^A-Za-z0-9]/g, ""), side = long.find((x) => s5.startsWith(x)), rest = side && [...s5.slice(side.length)].map((c) => LIKE[c] ?? c).join("");
      return rest && /^\d{1,2}$/.test(rest) ? [`${side} ${Number(rest)}`] : [];
    }), (r) => r)?.x;
  }
  function readRosterBoxes(boxes, dogs, sides) {
    const known = [...dogs];
    const head = boxes.findIndex((b) => b.names.some((t) => /dog.{0,3}s?\s*name/i.test(t)));
    const rows = boxes.flatMap((b, at) => {
      if (at <= head || !(b.ink || b.here) || b.names.some((t) => FOOT.test(t))) return [];
      const best = most(b.names.map(nameIn).filter((n) => !!n), (n) => `${n.name} ${n.letter}`);
      const like = best ? matchDog(best.x.name, best.x.letter, known) : [];
      const exact = like.filter((id) => known.some((d) => d.id === id && d.name.toLowerCase() === best.x.name.toLowerCase()));
      const sure = best && (best.n > 1 || exact.length);
      const run = boxRun(b.runs, sides);
      return [{ at, name: sure ? best.x.name : "", letter: sure ? best.x.letter : "", ...run ? { run } : {}, dogs: sure ? exact.length ? exact : like : [], here: b.here && !b.off, ...b.off ? { off: true } : {} }];
    });
    return rows.some((r) => r.name) && (head >= 0 || rows.filter((r) => r.name).length >= 3) ? rows : null;
  }
  function standing(w, yard, dog) {
    const v = w.visits.get(dog);
    if (!v) return "out";
    if (v.homeAt) return "home";
    return v.yard ? v.yard === yard ? "in" : "moved" : "out";
  }
  function rosterBodies(w, yard, dogs) {
    return dogs.flatMap(({ dog, run }) => {
      const v = w.visits.get(dog), now = standing(w, yard, dog);
      if (now === "home" || now === "in") return [];
      return [...v ? [] : [{ kind: "in", dog, stay: run ? "boarder" : "daycare", group: true }], { kind: "yard", dog, yard }];
    });
  }
  function rostersToday(lines, day) {
    const voided = voidedIds(lines);
    const byYard = /* @__PURE__ */ new Map();
    const mine = lines.filter((l) => l.kind === "roster" && dayOf(l.t) === day && !voided.has(l.id)).sort(inOrder);
    for (const l of mine) byYard.set(l.yard, { id: l.id, yard: l.yard, photo: l.photo, rows: l.rows, at: l.t });
    return [...byYard.values()];
  }
  function pastRosters(lines, day, rosterDays = ROSTER_DAYS) {
    const voided = voidedIds(lines);
    const after = rosterDays > 0 ? daysBefore(day, rosterDays) : "";
    const pick = /* @__PURE__ */ new Map();
    for (const l of lines.filter((l2) => l2.kind === "roster" && !voided.has(l2.id)).sort(inOrder)) {
      const d = dayOf(l.t);
      if (d > after && d < day) pick.set(`${d} ${l.yard}`, { id: l.id, yard: l.yard, photo: l.photo, rows: l.rows, at: l.t });
    }
    return [...pick.values()].sort((a, b) => a.at < b.at ? 1 : -1);
  }

  // src/core/floors.ts
  var onSide = (run, side) => run === side || run.startsWith(side + " ");
  function runsOn(side, inUse) {
    const used = [...new Set(inUse)].filter((r) => onSide(r, side.name)).sort();
    const n = side.count;
    if (!n) return used;
    const all = Array.from({ length: n }, (_, i) => `${side.name} ${i + 1}`);
    const off = used.filter((r) => !all.includes(r));
    const past = (r) => Number(r.slice(side.name.length)) > n;
    return [...off.filter((r) => !past(r)), ...all, ...off.filter(past)];
  }
  function ownersOf(w) {
    const out = /* @__PURE__ */ new Map();
    for (const d of w.dogs.values()) if (d.ownRun) out.set(d.ownRun, [...out.get(d.ownRun) ?? [], d.id]);
    return out;
  }
  function wardDogs(w, sides) {
    return [...w.visits.values()].filter((v) => !v.homeAt && v.run && sides.some((s5) => onSide(v.run, s5))).map((v) => v.dog);
  }
  function yardDogs(w, yard) {
    return [...w.visits.values()].filter((v) => !v.homeAt && v.yard === yard).map((v) => v.dog);
  }
  function floorBounds(f) {
    const x = Math.min(...f.rooms.map((r) => r.x)), y = Math.min(...f.rooms.map((r) => r.y));
    return { x, y, w: Math.max(...f.rooms.map((r) => r.x + r.w)) - x, h: Math.max(...f.rooms.map((r) => r.y + r.h)) - y };
  }
  function floorScale(f, screenW, minTap = 46) {
    const tap2 = f.rooms.filter((r) => r.sides || r.yard).map((r) => Math.min(r.w, r.h));
    const fit2 = screenW / floorBounds(f).w;
    return Math.min(3, Math.max(fit2, tap2.length ? minTap / Math.min(...tap2) : 0));
  }
  function blockRows(f) {
    const rows = [];
    for (const r of f.rooms.filter((x) => x.sides || x.yard).sort((a, b) => a.y - b.y || a.x - b.x)) {
      const row = rows.at(-1), mid3 = r.y + r.h / 2;
      if (row && mid3 <= Math.max(...row.map((o) => o.y + o.h))) row.push(r);
      else rows.push([r]);
    }
    return rows.map((row) => {
      const cols = [];
      for (const r of row.sort((a, b) => a.x - b.x || a.y - b.y)) {
        const over = (o) => Math.min(o.x + o.w, r.x + r.w) - Math.max(o.x, r.x) > Math.min(o.w, r.w) / 2;
        const col = cols.find((c) => c.some(over));
        if (col) col.push(r);
        else cols.push([r]);
      }
      return cols.map((c) => c.sort((a, b) => a.y - b.y || a.x - b.x));
    });
  }
  function homeFloor(floors) {
    const n = (f) => f.rooms.filter((r) => r.sides).length;
    const best = floors.reduce((a, f) => n(f) > (a ? n(a) : 0) ? f : a, void 0);
    return best?.id ?? "";
  }
  function wardRun(run, sides) {
    if (/\d/.test(run) || sides.some((s5) => s5.name === run)) return run;
    const like = sides.filter((s5) => s5.name.startsWith(run));
    return like.length === 1 ? like[0].name : run;
  }
  function listedRuns(w, lists) {
    const out = /* @__PURE__ */ new Map(), done3 = /* @__PURE__ */ new Set();
    for (const l of lists) for (const { dog, run } of l.rows) {
      const v = w.visits.get(dog);
      if (!run || done3.has(dog) || !w.dogs.has(dog) || v?.homeAt || v?.run) continue;
      done3.add(dog);
      const at = wardRun(run, w.sides);
      out.set(at, [...out.get(at) ?? [], { dog, from: l.from }]);
    }
    return out;
  }

  // src/core/pps.ts
  var halfAt = (t) => Number(t.slice(11, 13)) < 12 ? "am" : "pm";
  var byWhen2 = (a, b) => Date.parse(when(a)) - Date.parse(when(b)) || inOrder(a, b);
  var listDay = (l) => l.day ?? dayOf(l.t);
  function ppsBoard(lines, day) {
    const voided = voidedIds(lines);
    const list = lines.filter((l) => l.kind === "ppslist" && !voided.has(l.id) && listDay(l) === day).sort(inOrder).at(-1);
    if (!list) return null;
    const cats = /* @__PURE__ */ new Set();
    for (const l of lines) {
      if (voided.has(l.id)) continue;
      else if (l.kind === "dog" && l.species === "cat") cats.add(l.id);
      else if (l.kind === "dog-edit" && l.species === "cat") cats.add(l.dog);
    }
    const allCats = (r) => r.dogs.length > 0 && r.dogs.every((d) => cats.has(d));
    const rows = list.rows.map((r) => ({
      ...r,
      halves: Object.fromEntries(["am", "pm", "ew"].filter((h2) => r[h2] && !(h2 === "ew" && allCats(r))).map((h2) => [h2, { step: r.gp && h2 !== "ew" ? "group" : "waiting", mine: false, ids: [] }]))
    }));
    const open = /* @__PURE__ */ new Map();
    for (const l of lines.filter((x) => !voided.has(x.id) && dayOf(when(x)) === day).sort(byWhen2)) {
      if (l.kind === "ppsmark") {
        const r = rows.find((x) => x.dogs[0] === l.dog);
        if (!r?.halves[l.half]) continue;
        r.halves[l.half] = { step: l.to, mine: false, at: when(l), ids: [] };
        if (open.get(r) === l.half) open.delete(r);
      } else if (l.kind === "pps") {
        const r = rows.find((x) => x.dogs.includes(l.dog));
        if (!r) continue;
        if (l.what === "start") {
          if (open.has(r)) continue;
          const todo = (h3) => ["waiting", "started", "group"].includes(r.halves[h3]?.step ?? "");
          const first = halfAt(when(l)), other = first === "am" ? "pm" : "am";
          const h2 = todo(first) ? first : todo(other) ? other : void 0;
          if (h2) {
            r.halves[h2] = { step: "started", mine: true, at: when(l), dog: l.dog, ids: [l.id] };
            open.set(r, h2);
          }
        } else {
          const h2 = open.get(r);
          const cur = h2 && r.halves[h2];
          if (h2 && cur?.mine && cur.step === "started") {
            r.halves[h2] = { ...cur, step: "done", at: when(l), ids: [...cur.ids, l.id] };
            open.delete(r);
          }
        }
      } else if (l.kind === "count" && l.what === "extra" && l.dog) {
        const r = rows.find((x) => x.dogs.includes(l.dog));
        if (r?.halves.ew) r.halves.ew = { step: "done", mine: true, at: when(l), dog: l.dog, ids: [l.id] };
      }
    }
    return { id: list.id, photo: list.photo, at: list.t, rows };
  }
  var DAY = ["am", "pm"];
  var mark = (r, half, to) => ({ kind: "ppsmark", dog: r.dogs[0], half, to });
  var gpNow = (r) => (r.halves.pm ?? r.halves.am)?.step === "group";
  var inGroup = (b, dog, half) => !!b?.rows.some((r) => r.dogs.includes(dog) && (r.halves[half] ? r.halves[half].step === "group" : gpNow(r)));
  var toGroup = (r) => DAY.filter((h2) => r.halves[h2]?.step === "waiting").map((h2) => mark(r, h2, "group"));
  var outOfGroup = (r, from) => DAY.slice(DAY.indexOf(from)).filter((h2) => r.halves[h2]?.step === "group").map((h2) => mark(r, h2, "waiting"));
  function withGroup(b, rows) {
    const marks = [];
    const out = rows.map((r) => {
      const old = b?.rows.find((o) => o.dogs[0] === r.dogs[0]);
      if (!old) return r;
      if (!!r.gp === gpNow(old)) {
        const { gp: _g, ...rest } = r;
        return old.gp ? { ...rest, gp: true } : rest;
      }
      const [is, to] = r.gp ? ["waiting", "group"] : ["group", "waiting"];
      for (const h2 of DAY) if (r[h2] && old.halves[h2]?.step === is) marks.push(mark(r, h2, to));
      return r;
    });
    return { rows: out, marks };
  }
  function withHalves(b, dog, add, run) {
    const on = Object.fromEntries(add.map((h2) => [h2, true]));
    const has = b.rows.find((r) => r.dogs.includes(dog));
    const rows = b.rows.map(({ halves: _h, ...r }) => r.dogs.includes(dog) ? { ...r, ...on } : r);
    if (has) return { rows, marks: add.map((h2) => mark(has, h2, "waiting")) };
    return { rows: [...rows, { dogs: [dog], ...run ? { run } : {}, am: false, pm: false, mh: false, ew: false, ...on }], marks: [] };
  }
  function withRow(board, dog, edited) {
    return board.rows.map(({ halves: _h, ...r }) => r.dogs.includes(dog) ? edited : r);
  }
  function short12(hm3) {
    const h2 = Number(hm3.slice(0, 2)), m = hm3.slice(3, 5);
    return `${h2 % 12 || 12}${m === "00" ? "" : `:${m}`} ${h2 < 12 ? "AM" : "PM"}`;
  }
  function arrange(board, half, world, now) {
    const hm3 = stamp(now).slice(11, 16);
    const rows = board.rows.filter((r) => world.dogs.has(r.dogs[0]));
    const index = new Map(rows.map((r, i) => [r, i]));
    const red = (r) => r.mh || r.dogs.some((d) => world.dogs.get(d)?.card === "red") || !!r.run && world.runMarks.get(r.run) === "red";
    const away = (r) => {
      const v = world.visits.get(r.dogs[0]);
      if (v?.homeAt) return "gone home";
      if (!r.run && !v) return "not in yet";
      return void 0;
    };
    const shown2 = (r, walk) => {
      const why = away(r) ?? (walk ? r.ewAfter && r.ewAfter > hm3 ? `after ${short12(r.ewAfter)}` : void 0 : r.arrive && r.arrive > hm3 ? `arrives ${short12(r.arrive)}` : void 0);
      const flag = !walk && !why && r.leave && r.leave <= hm3 ? "leaving time passed" : void 0;
      return { row: r, ...why ? { why } : {}, ...flag ? { flag } : {} };
    };
    const out = { mh: [], waiting: [], started: [], walks: [], group: [], done: [], off: 0, offs: [], counts: { waiting: 0, started: 0, walks: 0 } };
    for (const r of rows) {
      const h2 = r.halves[half];
      if (h2?.step === "waiting") (red(r) ? out.mh : out.waiting).push(shown2(r, false));
      else if (h2?.step === "group") out.group.push(shown2(r, false));
      else if (h2?.step === "started") out.started.push({ row: r });
      else if (h2?.step === "done") out.done.push({ row: r, half });
      else if (h2?.step === "off") out.offs.push({ row: r, half });
      const w = r.halves.ew;
      if (w?.step === "waiting") out.walks.push(shown2(r, true));
      else if (w?.step === "done") out.done.push({ row: r, half: "ew" });
      else if (w?.step === "off") out.offs.push({ row: r, half: "ew" });
    }
    out.off = out.offs.length;
    const idx = (s5) => index.get(s5.row);
    const wait = (a, b) => Number(!!a.why) - Number(!!b.why) || Number(!a.row.leave) - Number(!b.row.leave) || (a.row.leave ?? "").localeCompare(b.row.leave ?? "") || Number(!!a.row.run) - Number(!!b.row.run) || idx(a) - idx(b);
    out.mh.sort(wait);
    out.waiting.sort(wait);
    out.walks.sort((a, b) => Number(!!a.why) - Number(!!b.why) || Number(!red(a.row)) - Number(!red(b.row)) || idx(a) - idx(b));
    out.started.sort((a, b) => (a.row.halves[half]?.at ?? "").localeCompare(b.row.halves[half]?.at ?? ""));
    const here = (s5) => s5.why !== "gone home";
    out.counts = { waiting: [...out.mh, ...out.waiting].filter(here).length, started: out.started.length, walks: out.walks.filter(here).length };
    return out;
  }
  function ppsLine(a) {
    const w = a.counts.walks;
    return `PPS: ${a.counts.waiting} waiting \xB7 ${a.counts.started} started${w ? ` \xB7 ${w} walk${w === 1 ? "" : "s"}` : ""}`;
  }
  function runPps(board, w) {
    const out = /* @__PURE__ */ new Map();
    for (const r of board?.rows ?? []) {
      const here = r.dogs.filter((d) => w.dogs.has(d) && !w.visits.get(d)?.homeAt);
      const dog = here[0];
      const run = here.map((d) => w.visits.get(d)?.run).find((x) => x) ?? (r.run && wardRun(r.run, w.sides));
      const marks = ["am", "pm", "ew"].flatMap((half) => {
        const s5 = r.halves[half]?.step;
        return s5 && s5 !== "off" ? [{ half, step: s5 }] : [];
      });
      if (dog && run && marks.length) out.set(run, [...out.get(run) ?? [], { dog, mh: r.mh, marks }]);
    }
    return out;
  }
  var ppsLeft = (p) => p.marks.some((m) => m.step !== "done" && m.step !== "group");

  // src/core/ppsread.ts
  var TITLE3 = /^[A-Z][a-z]+(?:[A-Z][a-z]+)?$/;
  var JOIN = /[&+]|(?<=[A-Za-z])\/(?=[A-Za-z])/g;
  var clean2 = (t) => t.replace(/^[^A-Za-z0-9]+|[^A-Za-z0-9]+$/g, "");
  var isName = (w) => TITLE3.test(w) && !FORM.has(w.toLowerCase());
  var HEADS = /* @__PURE__ */ new Set(["Name", "Dog", "Location", "Notes"]);
  var X_NEAR = 0.05;
  function noteTime(s5) {
    const m = s5.trim().toLowerCase().replace(/[\s.]/g, "").match(/^(\d{1,2})(?::(\d{2}))?([ap])m$/);
    if (!m) return void 0;
    const h2 = Number(m[1]), mi = Number(m[2] ?? 0);
    if (h2 < 1 || h2 > 12 || mi > 59) return void 0;
    return `${String(h2 % 12 + (m[3] === "p" ? 12 : 0)).padStart(2, "0")}:${String(mi).padStart(2, "0")}`;
  }
  function nameAt(ws, i) {
    if (!isName(clean2(ws[i].text.split(JOIN)[0]))) return null;
    const parts = [[]];
    for (let j = i; j < ws.length && j < i + 7; j++) {
      const raw = ws[j].text.trim();
      const c = clean2(raw);
      if (j > i && /^[A-Z]$/.test(c)) return parts.every((p) => p.length) ? { names: parts.map((p) => p.join(" ")), letter: c } : null;
      for (const [k, piece] of raw.split(JOIN).entries()) {
        if (k > 0) parts.push([]);
        const w = clean2(piece);
        if (!w) continue;
        if (!isName(w) || parts.at(-1).length >= 2) return null;
        parts.at(-1).push(w);
      }
      if (/[,;:]$/.test(raw)) return null;
    }
    return null;
  }
  function runIn(ws) {
    for (let i = 0; i < ws.length; i++) {
      const t = clean2(ws[i].text);
      const glued = t.match(/^([A-Z]{1,4})(\d{1,2})$/);
      if (glued) return `${glued[1]} ${Number(glued[2])}`;
      const next = clean2(ws[i + 1]?.text ?? "");
      if (/^[A-Z]{1,4}$/.test(t) && /^\d{1,2}$/.test(next)) return `${t} ${Number(next)}`;
      if (/^[A-Z]{2,5}$/.test(t)) return t;
    }
    return void 0;
  }
  var TIME = String.raw`(\d{1,2}(?::\d{2})?\s*[ap]\.?\s*m)`;
  var LEAVE = new RegExp(String.raw`leav\w*\W{0,4}` + TIME, "i");
  var ARRIVE = new RegExp(String.raw`arriv\w*\W{0,4}` + TIME, "i");
  var EW_AFTER = new RegExp(String.raw`(?:\bew\b|extra\s*walk)\W{0,3}after\W{0,4}` + TIME, "i");
  function readPpsList(lines, dogs) {
    const known = [...dogs];
    const sorted = lines.map((l) => [...l].sort((a, b) => a.x - b.x)).filter((l) => l.length);
    const ly = (l) => l.reduce((s5, w) => s5 + w.y, 0) / l.length;
    const head = sorted.find((l) => {
      const ws = new Set(l.map((w) => clean2(w.text)));
      return ws.has("AM") && ws.has("PM") && [...HEADS].some((h2) => ws.has(h2));
    });
    const colX = (w) => head?.find((x) => clean2(x.text) === w)?.x;
    const amX = colX("AM"), pmX = colX("PM"), notesX = colX("Notes");
    const below = head ? sorted.filter((l) => ly(l) > ly(head) + 3e-3) : sorted;
    const rows = [];
    for (const l of below) {
      for (let i = 0; i < l.length; i++) {
        const got = nameAt(l, i);
        if (!got) continue;
        const key = `${got.names.join("&")}|${got.letter}`;
        if (!rows.some((r) => r.key === key)) {
          const run = runIn(l.slice(0, i));
          const letterX = l.slice(i).find((w) => clean2(w.text) === got.letter)?.x ?? l[i].x;
          rows.push({ key, y: l[i].y, letterX, names: got.names.map((name) => ({ name, letter: got.letter, dogs: matchDog(name, got.letter, known) })), ...run ? { run } : {}, am: false, pm: false, mh: false, ew: false });
        }
        break;
      }
    }
    rows.sort((a, b) => a.y - b.y);
    const gaps = rows.slice(1).map((r, i) => r.y - rows[i].y).sort((a, b) => a - b);
    const tol = gaps.length ? Math.max(4e-3, 0.6 * gaps[Math.floor(gaps.length / 2)]) : 0.012;
    const rowOf = (y) => {
      let best;
      for (const r of rows) if (Math.abs(r.y - y) <= tol && (!best || Math.abs(r.y - y) < Math.abs(best.y - y))) best = r;
      return best;
    };
    const notes4 = /* @__PURE__ */ new Map();
    for (const l of below) {
      const parts = /* @__PURE__ */ new Map();
      for (const w of l) {
        const r = rowOf(w.y);
        if (!r) continue;
        if (/^[Xx]$/.test(clean2(w.text)) && head) {
          if (amX !== void 0 && Math.abs(w.x - amX) <= X_NEAR) r.am = true;
          if (pmX !== void 0 && Math.abs(w.x - pmX) <= X_NEAR) r.pm = true;
        }
        const from = notesX !== void 0 ? notesX - 0.05 : r.letterX + 0.01;
        if (w.x >= from) parts.set(r, [...parts.get(r) ?? [], w.text]);
      }
      for (const [r, ws] of parts) notes4.set(r, [...notes4.get(r) ?? [], ws.join(" ")]);
    }
    for (const r of rows) {
      const ls = notes4.get(r) ?? [];
      const find = (re) => ls.map((t) => t.match(re)?.[1]).find(Boolean);
      r.mh = ls.some((t) => /manager\s*handle/i.test(t));
      r.ew = ls.some((t) => /extra\s*walk|\bew\b/i.test(t));
      const leave2 = noteTime(find(LEAVE) ?? ""), arrive = noteTime(find(ARRIVE) ?? ""), after = noteTime(find(EW_AFTER) ?? "");
      if (leave2) r.leave = leave2;
      if (arrive) r.arrive = arrive;
      if (after) r.ewAfter = after;
    }
    return { header: !!head, rows: rows.map(({ y: _y, letterX: _x, key: _k, ...r }) => r) };
  }
  var linesOf = (t) => t.split(/\s\/\s|\n/);
  var SAME = "ckopsuvwxz";
  var capital = (w) => SAME.includes(w[0]) ? w[0].toUpperCase() + w.slice(1) : w;
  function most2(all) {
    const n = /* @__PURE__ */ new Map();
    for (const v of all) if (v) n.set(v, (n.get(v) ?? 0) + 1);
    const [top, next] = [...n].sort((a, b) => b[1] - a[1]);
    return top && top[1] !== next?.[1] && top[1] >= Math.min(2, all.length - 1 || 1) ? top[0] : void 0;
  }
  function boxName(line) {
    const parts = [[]];
    const raw = line.replace(JOIN, " & ").split(/\s+/).filter((t) => t === "&" || clean2(t));
    const done3 = (letter, glued = false) => parts.every((p) => p.length) ? { names: parts.map((p) => p.join(" ")), letter: letter.toUpperCase(), glued } : null;
    for (const [i, t] of raw.entries()) {
      if (t === "&") {
        parts.push([]);
        continue;
      }
      const c = clean2(t);
      if (i > 0 && /^[a-z]?[A-Z]$|^[a-z]$/.test(c)) return done3(c.at(-1));
      const w = capital(c), at = parts.at(-1);
      if (!isName(w) || at.length >= 2) return null;
      if (i === raw.length - 1 && /\.\W*$/.test(t) && w.length > 3 && (SAME + "COSUVWXZKP").includes(w.at(-1))) {
        at.push(w.slice(0, -1));
        return done3(w.at(-1), true);
      }
      at.push(w);
    }
    return null;
  }
  var NOTE_WORDS = ["manager", "handle", "handled", "extra", "walk", "walks", "after", "leaving", "leaves", "arriving", "arrives"];
  var hasMore = (t) => (t.replace(/\([^)]*\)/g, " ").toLowerCase().match(/[a-z]{4,}/g) ?? []).some((w) => !NOTE_WORDS.some((k) => k.includes(w) || nearlySame(w, k)));
  function paperDate(texts) {
    const votes = /* @__PURE__ */ new Map();
    for (const t of texts) {
      const m = t.match(/ate\W{0,4}[\s_]*(\d{1,2})\s*\/\s*(\d{1,2})(?!\d)/i), mo = Number(m?.[1]), d = Number(m?.[2]);
      if (!(mo >= 1 && mo <= 12 && d >= 1 && d <= 31)) continue;
      const k = `${String(mo).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
      votes.set(k, (votes.get(k) ?? 0) + 1);
    }
    const [a, b] = [...votes].sort((x, y) => y[1] - x[1]);
    return a && a[1] >= 2 && a[1] > (b?.[1] ?? 0) ? a[0] : void 0;
  }
  var paperDay = (date, today2) => [today2, daysBefore(today2, -1)].find((d) => d.slice(5) === date);
  function readPpsBoxes(boxes, dogs, sides) {
    const known = [...dogs], wards = new Set(sides.map((s5) => s5.toUpperCase()));
    const head = boxes.findIndex((b) => b.names.some((t) => /dog\W*name/i.test(t)));
    const rows = [];
    const unread = [];
    const runOf2 = (line) => {
      const t = line.toUpperCase().replace(/[^A-Z0-9]/g, "");
      if (t === "CUST") return t;
      const m = t.match(/^([A-Z]{1,5})(\d{1,2})$/);
      return m && Number(m[2]) > 0 && (!wards.size || wards.has(m[1])) ? `${m[1]} ${Number(m[2])}` : void 0;
    };
    for (const [at, b] of boxes.entries()) {
      if (at <= head) continue;
      const got = b.names.flatMap((t) => linesOf(t).slice(0, 2)).map(boxName).filter((g) => !!g).map((g) => ({ ...g, names: g.names.map((name) => ({ name, letter: g.letter, dogs: matchDog(name, g.letter, known) })) }));
      const rank2 = (g) => (g.names.every((n) => n.dogs.length) ? 2 : 0) + (g.glued ? 0 : 1);
      const best = got.sort((x, y) => rank2(y) - rank2(x))[0];
      if (!best && !b.am && !b.pm) continue;
      const run = most2(b.runs.map((t) => linesOf(t).map(runOf2).find(Boolean)));
      const time = (re) => most2(b.notes.map((t) => noteTime(t.match(re)?.[1] ?? "")));
      const any = (re) => b.notes.some((t) => re.test(t));
      const mh = any(/manager|handle/i), ew = any(/extra\s*walk|\bews*\b/i);
      const leave2 = time(LEAVE), arrive = time(ARRIVE), ewAfter = time(EW_AFTER);
      const nothing = !mh && !ew && !leave2 && !arrive && !ewAfter, more = b.notes.filter(hasMore).length * 2 > b.notes.length;
      const note2 = b.ink && nothing || !leave2 && any(/leaving/i) || more;
      (best ? rows : unread).push({ at, names: best?.names ?? [], ...flags({ run, am: b.am, pm: b.pm, mh, ew, leave: leave2, arrive, ewAfter, note: note2 }) });
    }
    return { header: head >= 0, rows, unread };
  }
  var flags = (r) => ({
    ...r.run ? { run: r.run } : {},
    am: r.am,
    pm: r.pm,
    mh: r.mh,
    ew: r.ew,
    ...r.leave ? { leave: r.leave } : {},
    ...r.arrive ? { arrive: r.arrive } : {},
    ...r.ewAfter ? { ewAfter: r.ewAfter } : {},
    ...r.note ? { note: true } : {},
    ...r.gp ? { gp: true } : {}
  });
  function itemsFromRead(rows) {
    const out = [];
    for (const { names: names2, at, ...r } of [...rows].sort((a, b) => (a.at ?? 0) - (b.at ?? 0))) {
      const place2 = at === void 0 ? {} : { at };
      const ns = names2.map((n) => ({ name: n.name, letter: n.letter, ...n.dogs.length === 1 ? { dog: n.dogs[0] } : {}, choices: n.dogs }));
      const key = ns.map((n) => n.dog ?? "").join("&");
      const known = ns.length > 0 && ns.every((n) => n.dog);
      const same2 = known ? out.find((o) => o.names.map((n) => n.dog ?? "").join("&") === key) : void 0;
      if (!same2) {
        out.push({ names: ns, ...flags(r), on: known, ...place2 });
        continue;
      }
      Object.assign(same2, flags({
        run: same2.run ?? r.run,
        am: same2.am || r.am,
        pm: same2.pm || r.pm,
        mh: same2.mh || r.mh,
        ew: same2.ew || r.ew,
        leave: same2.leave ?? r.leave,
        arrive: same2.arrive ?? r.arrive,
        ewAfter: same2.ewAfter ?? r.ewAfter,
        note: same2.note || r.note
      }));
    }
    return out;
  }
  function mergeRetake(old, fresh, dogs) {
    const used = /* @__PURE__ */ new Set();
    const named = (ids) => ids.map((d) => ({ name: dogs.get(d)?.name ?? "?", letter: dogs.get(d)?.letter ?? "", dog: d, choices: [d] }));
    const out = fresh.map((f) => {
      const first = f.names[0]?.dog;
      const o = first ? old.find((r) => !used.has(r) && r.dogs.includes(first)) : void 0;
      if (!o) return f;
      used.add(o);
      return {
        names: named(o.dogs),
        ...flags({ run: o.run ?? f.run, am: o.am || f.am, pm: o.pm || f.pm, mh: o.mh || f.mh, ew: o.ew || f.ew, leave: f.leave ?? o.leave, arrive: f.arrive ?? o.arrive, ewAfter: f.ewAfter ?? o.ewAfter, note: f.note || o.note, gp: o.gp || f.gp }),
        on: true,
        ...f.at === void 0 ? {} : { at: f.at }
      };
    });
    for (const o of old) if (!used.has(o)) out.push({ names: named(o.dogs), ...flags(o), on: true, missed: true });
    return out;
  }
  var allNamed = (it) => it.names.length > 0 && it.names.every((n) => !!n.dog);
  function dropName(it, n) {
    it.names = it.names.filter((x) => x !== n);
    it.on = allNamed(it);
  }
  var leftOut = (items) => items.filter((it) => it.on && it.names.length && it.names.every((n) => n.dog)).length - toListRows(items).length;
  function toListRows(items) {
    const seen2 = /* @__PURE__ */ new Set();
    const out = [];
    for (const it of items) {
      const ids = it.names.map((n) => n.dog);
      if (!it.on || !ids.length || ids.some((d) => !d) || !(it.am || it.pm || it.ew) || seen2.has(ids[0])) continue;
      seen2.add(ids[0]);
      const { names: _n, on: _o, missed: _m, ...r } = it;
      out.push({ dogs: ids, ...flags(r) });
    }
    return out;
  }

  // src/core/enemies.ts
  var isIn = (w, d) => {
    const v = w.visits.get(d);
    return !!v && !v.homeAt;
  };
  function enemyStatus(w) {
    const inBoth = [];
    const sameYard = [];
    for (const p of w.enemies) {
      if (!isIn(w, p.a) || !isIn(w, p.b)) continue;
      inBoth.push([p.a, p.b]);
      const ya = w.visits.get(p.a).yard, yb = w.visits.get(p.b).yard;
      if (ya && ya === yb) sameYard.push({ a: p.a, b: p.b, yard: ya });
    }
    return { inBoth, sameYard };
  }
  var enemiesOf = (w, dog) => w.enemies.flatMap((p) => p.a === dog ? [p.b] : p.b === dog ? [p.a] : []);
  function yardWarnings(w, dog) {
    const m = /* @__PURE__ */ new Map();
    for (const e of enemiesOf(w, dog)) {
      const v = w.visits.get(e);
      if (!v || v.homeAt || !v.yard) continue;
      m.set(v.yard, [...m.get(v.yard) ?? [], e]);
    }
    return m;
  }

  // src/core/archive.ts
  var regulars = (w) => [...w.dogs.values()].filter((d) => !d.archived);
  var archivedLike = (w, name, letter) => matchDog(name, letter, [...w.dogs.values()].filter((d) => d.archived));
  var backBodies = (w, ids) => [...new Set(ids)].filter((id) => w.dogs.get(id)?.archived).map((dog) => ({ kind: "dog-edit", dog, archived: false }));
  var officeText = (n, day) => `${Number(day.slice(0, 4)) - n.year >= 2 ? `From a ${n.year} card, check first` : `Office card ${n.year}`}: ${n.text}`;

  // src/core/yards.ts
  var activeYards = (yards2) => yards2.filter((y) => !y.retired);
  function yardUsage(lines, setup, id) {
    const onMap = (setup.floors ?? []).some((f) => f.rooms.some((r) => r.yard === id));
    const inLog = lines.some((l) => (l.kind === "yard" || l.kind === "yardtime" || l.kind === "roster") && l.yard === id);
    return { onMap, inLog };
  }
  var yardDeletable = (lines, setup, id) => {
    const u = yardUsage(lines, setup, id);
    return !u.onMap && !u.inLog;
  };

  // src/core/where.ts
  var mins = (hm3) => Number(hm3.slice(0, 2)) * 60 + Number(hm3.slice(3, 5));
  var clock = (s5) => {
    const hm3 = s5.length > 5 ? s5.slice(11, 16) : s5;
    const h2 = Number(hm3.slice(0, 2)) % 12 || 12;
    return `${h2}:${hm3.slice(3, 5)}`;
  };
  var DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  var weekday = (day) => DAYS[(/* @__PURE__ */ new Date(`${day}T12:00:00`)).getDay()];
  function yardName(setup, id) {
    return setup.yards.find((y) => y.id === id)?.name ?? `Yard ${id}`;
  }
  var MODE_NAME = { outside: "Outside", both: "Both", inside: "Inside" };
  function yardsOn(yards2, mode) {
    const active = activeYards(yards2);
    if (mode === "both") return active;
    const ys = active.filter((y) => y.set === (mode === "inside" ? "indoor" : "outdoor"));
    return ys.length ? ys : active;
  }
  function shouldBe(w, dog, now, setup, group) {
    const play = group && (group.yard ? `Group play, ${yardName(setup, group.yard)} by the roster` : "Group play, yard not known");
    const d = w.dogs.get(dog);
    const v = w.visits.get(dog);
    if (!d) return { text: "Unknown dog", basis: "", grey: true };
    if (!v) {
      if (play) return { text: play, basis: "By the PPS list. Not taken in on the phone", grey: true };
      const last = d.lastRun ? ` Last time ${d.lastRun.run} on ${weekday(d.lastRun.day)}.` : "";
      return { text: `Not in today.${last}`, basis: "", grey: true };
    }
    if (v.homeAt) return { text: `Gone home at ${clock(v.homeAt)}`, basis: "", grey: false };
    const note2 = v.today;
    const out = (text, basis) => ({ text, basis, grey: !!note2, ...note2 ? { note: note2 } : {} });
    const run = v.run ?? "its run";
    if (v.pulled) {
      return v.pulled.to ? out(`At ${v.pulled.to} since ${clock(v.pulled.at)}`, "Pulled") : out(`In ${run} since ${clock(v.pulled.at)}, sent back`, "Pulled");
    }
    if (v.stay === "boarder") {
      if (v.group && v.yard) return out(`${yardName(setup, v.yard)} since ${clock(v.yardAt)}`, "Back to its run: not known");
      if (play && !(setup.schedule && now.getHours() * 60 + now.getMinutes() < mins(setup.schedule.out))) return out(play, "By the PPS list. Back to its run: not known");
      return out(`In ${run}`, v.was ? `Boarder. Last in ${yardName(setup, v.was.yard)}, ${weekday(dayOf(v.was.at))}` : "Boarder");
    }
    const s5 = setup.schedule;
    if (!s5) return out("Times not set up", "Load the setup file");
    const m = now.getHours() * 60 + now.getMinutes();
    const sat = now.getDay() === 6;
    const set = setup.yards.find((y) => y.id === v.yard)?.set;
    const kind = w.mode !== "both" ? w.mode : set ? set === "indoor" ? "inside" : "outside" : mins(s5.end.inside[0]) > mins(s5.end.outside[0]) ? "inside" : "outside";
    const endFrom = sat ? s5.end.saturday : s5.end[kind][0];
    const endText = sat ? `Daycare ends ${clock(s5.end.saturday)} on Saturday` : `Daycare ends ${clock(s5.end[kind][0])} to ${clock(s5.end[kind][1])}`;
    if (m < mins(s5.out)) return out(`In ${run}`, `Out at ${clock(s5.out)} by the chart`);
    if (m >= mins(endFrom)) return out(`In ${run}`, endText);
    if (v.tags.has("half") && m >= mins(s5.half)) return out(`In ${run}`, `Half day, in from ${clock(s5.half)}`);
    if (v.tags.has("lunch") && m >= mins(s5.lunch[0]) && m < mins(s5.lunch[1]))
      return out(`In ${run} for lunch`, `Lunch ${clock(s5.lunch[0])} to ${clock(s5.lunch[1])}`);
    if (!v.yard && play) return out(play, "By the PPS list");
    if (!v.yard) return out("Yard not set", "Set it on the dog");
    return out(yardName(setup, v.yard), `Out at ${clock(s5.out)} by the chart`);
  }

  // src/ui/h.ts
  function h(tag, props, ...kids) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(props ?? {})) {
      if (v == null || v === false) continue;
      if (k === "class") el.className = String(v);
      else if (k.startsWith("on") && typeof v === "function") el.addEventListener(k.slice(2), v);
      else if (k === "value") el.value = String(v);
      else if (k === "style") el.style.cssText = String(v);
      else el.setAttribute(k, v === true ? "" : String(v));
    }
    const add = (k) => {
      if (k == null || k === false || k === "") return;
      if (Array.isArray(k)) {
        k.forEach(add);
        return;
      }
      el.append(typeof k === "object" ? k : String(k));
    };
    kids.forEach(add);
    return el;
  }
  function toast(msg, opt = {}) {
    document.querySelectorAll(".toast").forEach((t2) => t2.remove());
    const t = h(
      "div",
      { class: "toast" + (opt.red ? " red" : "") + (opt.action ? "" : " pass") },
      h("span", {}, msg),
      opt.action ? h("button", { onclick: () => {
        t.remove();
        opt.action[1]();
      } }, opt.action[0]) : null
    );
    document.body.append(t);
    setTimeout(() => t.remove(), opt.action ? 6e3 : opt.red ? 5e3 : 2600);
  }
  function busy(msg) {
    let halted = false;
    let fire = () => {
    };
    const stop = new Promise((ok) => {
      fire = ok;
    });
    const p = h("p", {}, msg);
    const b = h(
      "div",
      { class: "busy", role: "status" },
      p,
      h("button", { "data-cancel": "", onclick: () => {
        halted = true;
        b.remove();
        fire("stop");
      } }, "Stop")
    );
    document.body.append(b);
    return { say: (m) => {
      p.textContent = m;
    }, done: () => b.remove(), stop, stopped: () => halted };
  }
  function choose(title, items, opt = {}) {
    return new Promise((resolve) => {
      let done3 = false;
      const list = h("div", { class: "choices" });
      const finish = (v) => {
        if (done3) return;
        done3 = true;
        sheet.remove();
        resolve(v);
      };
      opt.bind?.(finish);
      const fill = (q) => {
        const n = q.trim().toLowerCase();
        const shown2 = n && opt.filter ? opt.filter(n) : items.filter((it) => !n || it.label.toLowerCase().includes(n));
        list.replaceChildren(...[...shown2, ...opt.extra ?? []].map((it) => h(
          "button",
          { class: "choice" + (it.warn ? " warn" : "") + (it.grey ? " grey" : ""), onclick: () => finish(it.value) },
          it.pic ?? null,
          h("span", {}, it.label),
          it.sub ? h("small", {}, it.sub) : null
        )));
      };
      const sheet = h(
        "div",
        { class: "sheet pick" },
        h("div", { class: "top" }, h("button", { class: "back", "data-cancel": "", onclick: () => finish(null) }, "Cancel"), h("b", {}, title)),
        opt.head ?? null,
        opt.search ? h("input", { type: "search", placeholder: "Type a name", autocomplete: "off", oninput: (e) => fill(e.target.value) }) : null,
        list
      );
      fill("");
      document.body.append(sheet);
      if (!items.length) sheet.querySelector("input")?.focus();
    });
  }
  function form(title, fields, ok = "Save", note2) {
    return new Promise((resolve) => {
      const inputs = fields.map((f) => h("input", { type: f.type ?? "text", value: f.value ?? "", maxlength: f.max, autocomplete: "off", autocapitalize: f.upper ? "characters" : "words", inputmode: f.num ? "numeric" : null, "aria-label": f.label }));
      const finish = (save) => {
        sheet.remove();
        resolve(save ? Object.fromEntries(fields.map((f, i) => [f.key, inputs[i].value.trim()])) : null);
      };
      const sheet = h(
        "div",
        { class: "sheet form" },
        h("div", { class: "top" }, h("button", { class: "back", "data-cancel": "", onclick: () => finish(false) }, "Cancel"), h("b", {}, title)),
        note2 ? h("p", { class: "hint" }, note2) : null,
        fields.map((f, i) => h("label", {}, h("span", {}, f.label), inputs[i], f.hint ? h("small", {}, f.hint) : null)),
        h("button", { class: "primary wide", onclick: () => finish(true) }, ok)
      );
      sheet.addEventListener("keydown", (e) => {
        if (e.key === "Enter") finish(true);
      });
      document.body.append(sheet);
      inputs[0]?.focus();
    });
  }
  function pickFile(accept, capture = false) {
    return new Promise((resolve) => {
      const i = h("input", { type: "file", accept, class: "hidden", capture: capture ? "environment" : null });
      i.addEventListener("change", () => {
        resolve(i.files?.[0] ?? null);
        i.remove();
      });
      document.body.append(i);
      i.click();
    });
  }
  function pickFiles(accept) {
    return new Promise((resolve) => {
      const i = h("input", { type: "file", accept, multiple: true, class: "hidden" });
      const end = (fs) => {
        resolve(fs);
        i.remove();
      };
      i.addEventListener("change", () => end([...i.files ?? []]));
      i.addEventListener("cancel", () => end([]));
      document.body.append(i);
      i.click();
    });
  }
  function download(name, text, type = "text/plain") {
    const url = URL.createObjectURL(new Blob([text], { type }));
    const a = h("a", { href: url, download: name });
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5e3);
  }

  // src/core/search.ts
  function findDogs(w, q) {
    const s5 = q.trim().toLowerCase();
    if (!s5) return [];
    const run = normRun(s5);
    const words = s5.split(/\s+/);
    const hits = [];
    for (const d of w.dogs.values()) {
      const v = w.visits.get(d.id);
      if (v?.run === run) {
        hits.push(d.id);
        continue;
      }
      const name = d.name.toLowerCase(), letter = d.letter.toLowerCase(), tell = (d.tell ?? "").toLowerCase();
      const ok = words.every((t, i) => i === 0 ? name.startsWith(t) : t === letter || tell && tell.startsWith(t) || name.startsWith(t));
      if (ok) hits.push(d.id);
    }
    const here = (id) => w.visits.has(id) ? 0 : w.dogs.get(id).archived ? 2 : 1;
    return hits.sort((a, b) => here(a) - here(b) || w.dogs.get(a).name.localeCompare(w.dogs.get(b).name));
  }

  // src/ui/icons.ts
  var USUAL = { daycare: "Daycare dog", boarder: "Boarding dog" };
  var COLOURS = {
    k: "#14211c",
    g: "#b9e34b",
    G: "#86b92c",
    w: "#ffffff",
    // ball
    n: "#17163a",
    b: "#8b8cff",
    B: "#5b5bd6",
    t: "#f2c48a",
    T: "#b97f45",
    m: "#fff3c4"
    // suitcase
  };
  var ART = {
    daycare: [
      ".....kkkkkk.....",
      "...kkggggggkk...",
      "..kggggggggwgk..",
      ".kggggggggwgggk.",
      ".kgggggggwggggk.",
      "kggggggggwgggggk",
      "kggggggggwgggggk",
      "kwwgggggggwggggk",
      "kggwwgggggwwgggk",
      "kggggwgggggwwwwk",
      "kgggggwgggggggGk",
      ".kggggwggggggGk.",
      ".kggggwgggggGGk.",
      "..kgggwggggGGk..",
      "...kkgwgGGGkk...",
      ".....kkkkkk....."
    ],
    boarder: [
      "................",
      ".....nnnnnn.....",
      "....nttttttn....",
      "....ntnnnntn....",
      ".nnnnnnnnnnnnnn.",
      "nbbbtTbbbbtTbbbn",
      "nbbbtTbbbbtTbbbn",
      "nbbbtTbbbbtTbbbn",
      "nbbbtTbbbbtTbbbn",
      "nBBBtTnnnntTBBBn",
      "nBBBtTnmmntTBBBn",
      "nBBBtTnnnntTBBBn",
      "nBBBtTBBBBtTBBBn",
      "nBBBtTBBBBtTBBBn",
      ".nnnnnnnnnnnnnn.",
      "..nn........nn.."
    ]
  };
  var NS = "http://www.w3.org/2000/svg";
  var made = /* @__PURE__ */ new Map();
  function stayIcon(kind) {
    let svg = made.get(kind);
    if (!svg) {
      svg = document.createElementNS(NS, "svg");
      for (const [k, v] of Object.entries({ viewBox: "0 0 16 16", class: "px", "shape-rendering": "crispEdges", role: "img", "aria-label": USUAL[kind], "data-usual": kind })) svg.setAttribute(k, v);
      const paths = /* @__PURE__ */ new Map();
      ART[kind].forEach((row, y) => {
        for (const run of row.matchAll(/([^.])\1*/g)) paths.set(run[1], `${paths.get(run[1]) ?? ""}M${run.index} ${y}h${run[0].length}v1h-${run[0].length}z`);
      });
      for (const [c, d] of paths) {
        const p = document.createElementNS(NS, "path");
        p.setAttribute("fill", COLOURS[c]);
        p.setAttribute("d", d);
        svg.append(p);
      }
      made.set(kind, svg);
    }
    return svg.cloneNode(true);
  }
  var badged = (face2, d) => h("span", { class: "fw" }, face2, d.usual ? stayIcon(d.usual) : null);

  // src/ui/bits.ts
  var HUES = [168, 200, 24, 280, 330, 120, 45, 0, 240, 90];
  var hue = (s5) => HUES[[...s5].reduce((a, c) => a + c.charCodeAt(0), 0) % HUES.length];
  function faceEl(app, d, cls = "") {
    const el = h("span", { class: `face ${cls}${d.species === "cat" ? " cat" : ""}`, style: `background:hsl(${hue(d.id)} 45% 42%)` }, d.name.slice(0, 1) + d.letter);
    if (d.face) {
      app.thumb(d.face, cls.includes("big") ? "full" : "thumb").then((url) => {
        if (url) el.replaceChildren(h("img", { src: url, alt: "" }));
      });
    }
    return el;
  }
  function sheetPeek(blob) {
    const url = URL.createObjectURL(blob);
    const open = () => {
      const big = h(
        "div",
        { class: "sheet pick peekbig" },
        h("div", { class: "top" }, h("button", { class: "back", "data-cancel": "", onclick: () => big.remove() }, "Close"), h("b", {}, "The photo")),
        h("img", { src: url, alt: "The photo being checked", class: "peekfull" })
      );
      document.body.append(big);
    };
    const node = h(
      "button",
      { class: "peek", onclick: open, "aria-label": "See the whole photo" },
      h("img", { src: url, alt: "", class: "peekimg" }),
      h("small", {}, "Tap to see the whole photo")
    );
    return { node, revoke: () => URL.revokeObjectURL(url) };
  }
  var nameOf = (app, id) => {
    const d = app.world.dogs.get(id);
    return d ? label(d) : "unknown dog";
  };
  var names = (app, ids) => ids.map((i) => nameOf(app, i)).join(" + ");
  var together = (app, ids) => {
    const ds = ids.map((i) => app.world.dogs.get(i));
    if (ds.length > 1 && ds.every((d) => d && !d.tell && d.letter === ds[0].letter)) return `${ds.map((d) => d.name).join(" & ")} ${ds[0].letter}`;
    return ids.map((i) => nameOf(app, i)).join(" & ");
  };
  var oldText = (app, id) => {
    const y = app.world.dogs.get(id)?.archived;
    return y ? `Archived, ${y} card` : "";
  };
  function cardText(app, d) {
    if (d.card === "red") return { text: app.setup.words?.red ?? "RED CARD", cls: "card red" };
    if (d.card === "yellow") return { text: app.setup.words?.yellow ?? "Yellow card", cls: "card yellow" };
    return { text: "Check the door.", cls: "card none" };
  }
  var yardsToday = (app) => yardsOn(app.setup.yards, app.world.mode);
  function runText(app, id) {
    const v = app.world.visits.get(id);
    if (!v?.run) return "-";
    return v.run;
  }
  function runSinceText(app, id) {
    const v = app.world.visits.get(id);
    if (!v?.run || !v.runSince) return "No run yet";
    return v.runSince.slice(0, 10) < app.world.day ? `${v.run} since ${weekday(v.runSince.slice(0, 10))}. Check.` : `${v.run} since ${clock(v.runSince)}`;
  }
  function groupOf(app, id) {
    if (!inGroup(app.board, id, halfAt(stamp(app.now())))) return void 0;
    const yard = app.rosters.find((r) => r.rows.some((x) => x.dog === id))?.yard;
    return yard ? { yard } : {};
  }
  function dogRow(app, id, clashes, foes) {
    const d = app.world.dogs.get(id);
    const v = app.world.visits.get(id);
    const w = shouldBe(app.world, id, app.now(), app.setup, groupOf(app, id));
    const tags = [v?.stay === "boarder" ? v.group ? "boarder, group" : "boarder" : "", v?.tags.has("lunch") ? "lunch" : "", v?.tags.has("half") ? "half day" : ""].filter(Boolean);
    const ros = v ? void 0 : app.rosters.find((r) => r.rows.some((x) => x.dog === id));
    if (ros) tags.push(`${yardName(app.setup, ros.yard)} roster`);
    if (d.archived) tags.push(`${d.archived} office card`);
    const cls = ["row", d.card === "red" ? "red" : "", d.card === "yellow" ? "yellow" : "", clashes.has(id) ? "clash" : foes.has(id) ? "foe" : "", v && !v.homeAt ? "" : "grey", v?.today ? "noted" : ""];
    return h(
      "button",
      { class: cls.filter(Boolean).join(" "), onclick: () => app.openDog(id), "data-dog": id },
      badged(faceEl(app, d), d),
      h("span", { class: "nm" }, d.card === "red" ? h("b", { class: "redtag" }, "RED ") : null, label(d), h("small", {}, v?.today ? `Note: ${v.today}` : tags.join(" \xB7 "))),
      h("span", { class: "rn" }, v ? runText(app, id) : ""),
      h("span", { class: "wh" }, clashes.has(id) ? "ENEMY" : v || groupOf(app, id) ? w.text : d.archived ? "Archived" : "Not in")
    );
  }
  function clashSets(app) {
    const es = enemyStatus(app.world);
    return { es, clashes: new Set(es.sameYard.flatMap((c) => [c.a, c.b])), foes: new Set(es.inBoth.flat()) };
  }
  function allRuns(app) {
    const out = [];
    for (const s5 of app.world.sides) {
      if (s5.count) for (let i = 1; i <= s5.count; i++) out.push(`${s5.name} ${i}`);
      else out.push(s5.name);
    }
    for (const r of [...[...app.world.visits.values()].map((v) => v.run), ...ownersOf(app.world).keys()]) if (r && !out.includes(r)) out.push(r);
    return out;
  }
  var noDogs = (app, run) => app.setup.noDogs?.[run];
  async function okRun(app, run) {
    const why = noDogs(app, run);
    if (!why) return true;
    return await choose(`${run}: not for dogs`, [
      { label: "Pick another run", value: "no" },
      { label: "Put it there anyway", value: "yes", warn: true }
    ], { head: h("div", { class: "foe-line" }, why) }) === "yes";
  }
  function whyRun(app, run, why, dog) {
    const others = [...app.world.visits.values()].filter((v) => v.run === run && !v.homeAt && v.dog !== dog).map((v) => nameOf(app, v.dog));
    return [why, others.length ? `In it now: ${others.join(", ")}` : "", noDogs(app, run) ? "Not for dogs" : ""].filter(Boolean).join(". ");
  }
  async function pickRun(app, title, last, dog) {
    const runs2 = allRuns(app);
    const taken = /* @__PURE__ */ new Map();
    for (const v of app.world.visits.values()) if (v.run && !v.homeAt) taken.set(v.run, [...taken.get(v.run) ?? [], nameOf(app, v.dog)]);
    const own = dog ? app.world.dogs.get(dog)?.ownRun : void 0;
    const owners = ownersOf(app.world);
    const item = (r, why) => ({
      label: r,
      value: r,
      warn: !!noDogs(app, r),
      sub: why ? whyRun(app, r, why, dog) : [taken.get(r)?.join(", ") ?? (owners.has(r) ? `${names(app, owners.get(r))}'s permanent run` : ""), noDogs(app, r) ? "Not for dogs" : ""].filter(Boolean).join(". ")
    });
    const top = [...own ? [item(own, "its permanent run")] : [], ...last && last !== own ? [item(last, "last time")] : []];
    const items = [...top, ...runs2.filter((r) => r !== last && r !== own).map((r) => item(r))];
    const got = await choose(title, items, {
      search: true,
      filter: (q) => {
        const n = normRun(q);
        return [...items.filter((i) => i.value.startsWith(n) || i.value.toLowerCase().startsWith(q)), ...runs2.includes(n) ? [] : [{ label: `Use ${n}`, value: n }]];
      },
      extra: [{ label: "Type a run", value: "#type" }]
    });
    if (got !== "#type") return got;
    const f = await form("Which run?", [{ key: "run", label: "Run", hint: "Like J 12, LSA 3 or B 10", upper: true }]);
    return f?.run ? normRun(f.run) : null;
  }
  async function pickRunNum(app, title, last, dog) {
    const counts = new Map(app.world.sides.map((s5) => [s5.name, s5.count]));
    const wardNames = app.world.sides.map((s5) => s5.name);
    const own = dog ? app.world.dogs.get(dog)?.ownRun : void 0;
    const wardOf = (r) => r ? r.split(" ")[0] : void 0;
    for (const w of [wardOf(own), wardOf(last)]) if (w && !wardNames.includes(w)) {
      wardNames.push(w);
      counts.set(w, void 0);
    }
    const taken = /* @__PURE__ */ new Map();
    for (const v of app.world.visits.values()) if (v.run && !v.homeAt) taken.set(v.run, [...taken.get(v.run) ?? [], nameOf(app, v.dog)]);
    const topItem = (r, why) => ({ label: r, value: r, sub: whyRun(app, r, why, dog), warn: !!noDogs(app, r) });
    const top = [
      ...own ? [topItem(own, "its permanent run")] : [],
      ...last && last !== own ? [topItem(last, "last time")] : []
    ];
    const wardItems = wardNames.map((w) => ({ label: w, value: `#ward:${w}`, sub: counts.get(w) ? `runs 1-${counts.get(w)}` : "any number" }));
    const got = await choose(title, [...top, ...wardItems], { extra: [{ label: "Type a run", value: "#type" }] });
    if (got === null) return null;
    if (got === "#type") {
      const f = await form("Which run?", [{ key: "run", label: "Run", hint: "Like J 12, LSA 3 or B 10", upper: true }]);
      return f?.run ? normRun(f.run) : null;
    }
    if (!got.startsWith("#ward:")) return got;
    const ward = got.slice("#ward:".length);
    return pickNumber(app, ward, counts.get(ward), taken);
  }
  async function pickNumber(app, ward, count2, taken) {
    if (count2) {
      const items = [];
      for (let i = 1; i <= count2; i++) {
        const r = normRun(`${ward} ${i}`);
        items.push({ label: String(i), value: String(i), warn: !!noDogs(app, r), sub: [taken.get(r)?.join(", "), noDogs(app, r) ? "Not for dogs" : ""].filter(Boolean).join(". ") });
      }
      const got = await choose(`${ward}: which run?`, items, { extra: [{ label: `Just ${ward}`, value: "#bare" }, { label: "Type a number", value: "#type" }] });
      if (got === null) return null;
      if (got === "#bare") return normRun(ward);
      if (got !== "#type") return normRun(`${ward} ${got}`);
    }
    const f = await form(`${ward}: run number`, [{ key: "n", label: "Run number", hint: `Leave empty for just ${ward}` }]);
    if (!f) return null;
    const n = f.n.replace(/\D/g, "");
    return n ? normRun(`${ward} ${n}`) : normRun(ward);
  }
  async function pickRunFor(app, dog, last) {
    for (; ; ) {
      const r = await pickRunNum(app, `Run for ${nameOf(app, dog)}`, last, dog);
      if (!r || await okRun(app, r)) return r;
    }
  }
  async function pickStay(app, id) {
    const last = app.world.dogs.get(id)?.lastStay;
    const cat = app.world.dogs.get(id)?.species === "cat";
    const all = [
      { of: "daycare", label: "Daycare", value: { stay: "daycare", group: true } },
      { of: "boarder", label: "Boarding, in group play", value: { stay: "boarder", group: true } },
      { of: "boarder", label: "Boarding, not in group play", value: { stay: "boarder", group: false } }
    ];
    const items = all.filter((i) => !(cat && i.of === "daycare"));
    items.sort((a, b) => Number(b.of === last) - Number(a.of === last));
    return choose(`${nameOf(app, id)}: ${cat ? "boarding" : "daycare or boarding"}?`, items.map((i) => ({ ...i, pic: stayIcon(i.of), ...i.of === last ? { sub: "last time" } : {} })));
  }
  async function askStay(app, pre) {
    const f = await form("Boarding stay", [
      { key: "arrive", label: "Arrival", type: "date", value: pre?.arrive ?? app.world.day },
      { key: "depart", label: "Departure", type: "date", value: pre?.depart ?? "" },
      { key: "services", label: "Special services (optional)", value: pre?.services ?? "" }
    ], "Save", "No client names, no medicine.");
    if (!f) return null;
    const arrive = f.arrive || app.world.day;
    return { arrive, depart: f.depart || arrive, ...f.services ? { services: f.services } : {} };
  }
  async function pickYard(app, dog, roster) {
    const warn = yardWarnings(app.world, dog);
    const last = app.world.dogs.get(dog)?.lastYard;
    const ys = yardsToday(app);
    const items = ys.map((y) => ({
      label: y.name + (y.id === roster ? " (roster)" : y.id === last ? " (last time)" : ""),
      value: y.id,
      sub: warn.has(y.id) ? `${names(app, warn.get(y.id))} is here, enemy` : y.desc,
      warn: warn.has(y.id)
    }));
    const rank2 = (v) => v === roster ? 0 : v === last ? 1 : 2;
    items.sort((a, b) => rank2(a.value) - rank2(b.value));
    const extra = [{ label: "Later", value: "#later" }, { label: "Type a yard", value: "#type" }];
    let got = await choose(app.world.mode === "inside" ? "Yard (inside day)" : "Yard", items, { extra });
    if (got === "#later") return null;
    if (got === "#type") {
      const f = await form("Which yard?", [{ key: "y", label: "Yard", hint: "A number or a letter" }]);
      got = f?.y ? f.y : null;
    }
    if (got && warn.has(got)) {
      const sure = await choose(`${names(app, warn.get(got))} is in there. Enemy.`, [
        { label: "Pick another yard", value: "no" },
        { label: "Put it there anyway", value: "yes", warn: true }
      ]);
      if (sure !== "yes") return pickYard(app, dog, roster);
    }
    return got;
  }
  async function pickDog(app, title, first, opt = {}) {
    const seen2 = new Set(first.map((f) => f.id));
    const sub2 = (id) => {
      const v = app.world.visits.get(id);
      const wk = weeksAway(app.world, id, app.world.day);
      return v && !v.homeAt ? `in, ${v.run ?? "no run"}` : wk ? `back after ${wk} weeks` : oldText(app, id);
    };
    const mk = (id, s5) => ({ label: nameOf(app, id), value: id, sub: s5 ?? sub2(id), grey: !!app.world.dogs.get(id)?.archived || app.expected.includes(id) && !app.world.visits.has(id) });
    const rest = opt.others === false ? [] : regulars(app.world).filter((d) => !seen2.has(d.id)).sort((a, b) => label(a).localeCompare(label(b))).map((d) => mk(d.id));
    const items = [...first.map((f) => mk(f.id, f.sub)), ...rest];
    const got = await choose(title, items, {
      search: true,
      head: opt.head,
      bind: opt.bind,
      filter: (q) => findDogs(app.world, q).map((id) => mk(id)),
      extra: [{ label: "+ New dog", value: "#new" }, { label: "+ New cat", value: "#newcat" }]
    });
    if (got === "#newcat") return newDog(app, opt.prefill?.(), false, "cat");
    if (got !== "#new") return got;
    return newDog(app, opt.prefill?.());
  }
  async function askArchived(app, name, letter) {
    const old = archivedLike(app.world, name, letter);
    if (!old.length) return "new";
    return choose(`Is it this ${name} ${letter}?`, [
      ...old.map((id) => ({ label: `Yes, ${nameOf(app, id)}`, value: id, sub: oldText(app, id), pic: faceEl(app, app.world.dogs.get(id), "mid") })),
      { label: "No, another dog", value: "new" }
    ], { head: h("p", { class: "hint" }, "Runboard only has an old office card for it. Check the picture.") });
  }
  var newText = (app, name, letter) => archivedLike(app.world, name, letter).length ? { ask: `In the archive? ${name} ${letter}`, add: `Check ${name} ${letter}` } : { ask: `New dog? ${name} ${letter}`, add: `Add ${name} ${letter}` };
  async function newDog(app, pre, asked = false, species) {
    const word2 = species === "cat" ? "cat" : "dog";
    const Word = species === "cat" ? "Cat" : "Dog";
    if (pre && !asked) {
      const was = await askArchived(app, pre.name, pre.letter);
      if (was !== "new") return was;
      asked = archivedLike(app.world, pre.name, pre.letter).length > 0;
    }
    let tellNeeded = false;
    let cur = { name: pre?.name ?? "", letter: pre?.letter ?? "", tell: "" };
    for (; ; ) {
      const f = await form(`New ${word2}`, [
        { key: "name", label: `${Word} name`, value: cur.name },
        { key: "letter", label: "First letter of the family name", max: 1, upper: true, hint: "Only the letter. Never the whole name.", value: cur.letter },
        { key: "tell", label: tellNeeded ? "How to tell them apart (needed)" : "How to tell apart (only if two share a name)", hint: 'Like "brown" or "small"', value: cur.tell }
      ], "Add", "No client names, no medicine.");
      if (!f) return null;
      cur = f;
      const name = f.name.replace(/\s+/g, " ");
      const letter = f.letter.slice(0, 1).toUpperCase();
      if (!name || !letter) continue;
      if (!asked) {
        const was = await askArchived(app, name, letter);
        if (was !== "new") {
          if (was) return was;
          continue;
        }
        asked = archivedLike(app.world, name, letter).length > 0;
      }
      const twin = [...app.world.dogs.values()].some((d) => d.name.toLowerCase() === name.toLowerCase() && d.letter === letter);
      if (twin && !f.tell) {
        tellNeeded = true;
        continue;
      }
      const [l] = await app.act({ kind: "dog", name: name[0].toUpperCase() + name.slice(1), letter, ...f.tell ? { tell: f.tell } : {}, ...species ? { species } : {} });
      return l.id;
    }
  }

  // src/core/cardimage.ts
  function inkMask(px, rule) {
    const out = new Uint8Array(px.w * px.h);
    const d = px.data;
    for (let i = 0, p = 0; p < out.length; i += 4, p++) {
      const r = d[i], g = d[i + 1], b = d[i + 2];
      if (rule === "diff") {
        out[p] = g - r > 30 && g >= b && g < 200 ? 1 : 0;
        continue;
      }
      const max = Math.max(r, g, b), min = Math.min(r, g, b), c = max - min;
      if (!c || max < 40 || max > 215 || c / max < 0.235) continue;
      const hue2 = max === r ? 60 * ((g - b) / c % 6) : max === g ? 60 * ((b - r) / c) + 120 : 60 * ((r - g) / c) + 240;
      const deg = hue2 < 0 ? hue2 + 360 : hue2;
      out[p] = deg >= 99 && deg <= 191 ? 1 : 0;
    }
    return out;
  }
  function tooGreen(mask) {
    let on = 0;
    for (const v of mask) on += v;
    return on > mask.length * 0.2;
  }
  function inkBox(mask, w, h2) {
    let x0 = w, y0 = h2, x1 = -1, y1 = -1;
    for (let y = 0; y < h2; y++) for (let x = 0; x < w; x++) {
      if (!mask[y * w + x]) continue;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
    }
    return x1 < 0 ? null : { x0, y0, x1, y1 };
  }
  function nameBox(mask, w, h2) {
    const least = Math.max(2, Math.round(h2 * 2e-3));
    const col = new Uint32Array(w);
    for (let y = 0; y < h2; y++) for (let x = 0; x < w; x++) if (mask[y * w + x]) col[x]++;
    let x1 = w - 1;
    while (x1 >= 0 && col[x1] < least) x1--;
    if (x1 < 0) return null;
    const gap = Math.max(3, Math.round(w * 0.05));
    let x0 = x1;
    for (let x = x1, blank = 0; x >= 0 && blank <= gap; x--) {
      if (col[x] >= least) {
        x0 = x;
        blank = 0;
      } else blank++;
    }
    let y0 = h2, y1 = -1;
    for (let y = 0; y < h2; y++) for (let x = x0; x <= x1; x++) if (mask[y * w + x]) {
      if (y < y0) y0 = y;
      y1 = y;
      break;
    }
    return { x0, y0, x1, y1 };
  }
  function whiteOf(px) {
    const n = new Uint32Array(256);
    let all = 0;
    for (let i = 0; i < px.data.length; i += 16) {
      n[Math.max(px.data[i], px.data[i + 1], px.data[i + 2])]++;
      all++;
    }
    for (let v = 255, seen2 = 0; v >= 0; v--) {
      seen2 += n[v];
      if (seen2 >= all * 0.1) return v;
    }
    return 255;
  }
  var busy2 = (d, i, dark) => {
    const r = d[i], g = d[i + 1], b = d[i + 2];
    return Math.max(r, g, b) < dark || Math.max(r, g, b) - Math.min(r, g, b) > 60;
  };
  function longest(n, share2, min) {
    let best = null;
    for (let i = 0; i < n; ) {
      if (share2(i) < min) {
        i++;
        continue;
      }
      let j = i;
      while (j < n && share2(j) >= min) j++;
      if (!best || j - i > best[1] - best[0]) best = [i, j];
      i = j;
    }
    return best;
  }
  function findPicture(px, name) {
    const { w, h: h2, data } = px;
    const dark = whiteOf(px) * 0.83;
    const right = Math.min(Math.max(name.x0, 0), w);
    const top = Math.max(0, name.y0), bottom = Math.min(h2 - 1, name.y1);
    if (bottom < top) return null;
    const col = new Float64Array(right);
    for (let x2 = 0; x2 < right; x2++) {
      let n = 0;
      for (let y2 = top; y2 <= bottom; y2++) if (busy2(data, (y2 * w + x2) * 4, dark)) n++;
      col[x2] = n / (bottom - top + 1);
    }
    const xs = longest(right, (x2) => col[x2], 0.2);
    if (!xs || xs[1] - xs[0] < h2 * 0.25) return null;
    const [cx0, cx1] = xs;
    const row = (y2) => {
      let n = 0;
      for (let x2 = cx0; x2 < cx1; x2++) if (busy2(data, (y2 * w + x2) * 4, dark)) n++;
      return n / (cx1 - cx0);
    };
    const ys = longest(h2, row, 0.3);
    if (!ys || ys[1] - ys[0] < h2 * 0.25) return null;
    const size = Math.min(cx1 - cx0, ys[1] - ys[0]);
    const x = Math.round((cx0 + cx1 - size) / 2), y = Math.round((ys[0] + ys[1] - size) / 2);
    return { x, y, size };
  }

  // src/core/grid.ts
  var INK = 0.82;
  function flatten({ w, h: h2, data }, r = Math.round(Math.max(w, h2) / 80)) {
    const g = new Float32Array(w * h2), sum = new Float64Array((w + 1) * (h2 + 1));
    for (let y = 0; y < h2; y++) {
      let s5 = 0;
      for (let x = 0; x < w; x++) {
        const i = y * w + x;
        g[i] = 0.3 * data[i * 4] + 0.59 * data[i * 4 + 1] + 0.11 * data[i * 4 + 2];
        s5 += g[i];
        sum[(y + 1) * (w + 1) + x + 1] = sum[y * (w + 1) + x + 1] + s5;
      }
    }
    const v = new Float32Array(w * h2);
    for (let y = 0; y < h2; y++) {
      const y0 = Math.max(0, y - r) * (w + 1), y1 = Math.min(h2, y + r + 1) * (w + 1), rows = (y1 - y0) / (w + 1);
      for (let x = 0; x < w; x++) {
        const x0 = Math.max(0, x - r), x1 = Math.min(w, x + r + 1);
        const mean = (sum[y1 + x1] - sum[y0 + x1] - sum[y1 + x0] + sum[y0 + x0]) / ((x1 - x0) * rows);
        v[y * w + x] = g[y * w + x] / (mean || 1);
      }
    }
    return { w, h: h2, v };
  }
  function runs({ w, h: h2, v }, down, lo, hi) {
    const out = [];
    const [n, m, step, next] = down ? [w, h2, w, 1] : [h2, w, 1, w];
    for (let a = 0; a < n; a++) {
      for (let b = 0, i = a * next; b < m; ) {
        if (v[i] >= INK) {
          b++;
          i += step;
          continue;
        }
        const from = b;
        while (b < m && v[i] < INK) {
          b++;
          i += step;
        }
        if (b - from >= lo && b - from <= hi) out.push(a, (from + b - 1) / 2);
      }
    }
    return out;
  }
  var SLOPE = 0.14;
  var SLOPE_STEP = 4e-3;
  var BIN = 2;
  function rules(pts, along, across, near2, min) {
    const ns = Math.round(2 * SLOPE / SLOPE_STEP) + 1, off = across * 0.2, nc = Math.ceil(across * 1.4 / BIN);
    const acc = new Uint16Array(ns * nc);
    for (let p = 0; p < pts.length; p += 2) {
      const a = pts[p] - along / 2, c = pts[p + 1] + off;
      for (let i = 0; i < ns; i++) {
        const k = Math.round((c - (i * SLOPE_STEP - SLOPE) * a) / BIN);
        if (k > 0 && k < nc - 1) acc[i * nc + k]++;
      }
    }
    const found = [];
    for (let i = 0; i < ns; i++) {
      for (let k = 1; k < nc - 1; k++) {
        const n = acc[i * nc + k - 1] + acc[i * nc + k] + acc[i * nc + k + 1];
        if (n >= min) found.push([n, i, k]);
      }
    }
    found.sort((a, b) => b[0] - a[0]);
    const out = [];
    for (const [votes, i, k] of found) {
      const at = k * BIN - off;
      if (!out.some((o) => Math.abs(o.at - at) < near2)) out.push({ at, slope: i * SLOPE_STEP - SLOPE, votes });
    }
    return out;
  }
  var PPS_FORM = { cols: [-0.12, 0, 0.241, 0.33, 0.464, 0.626, 0.712, 0.838, 1, 1.365], thick: 5 };
  var ROSTER_FORM = { cols: [-0.995, 0, 0.36, 0.72, 1, 2.6], least: 0.12 };
  function columns(g, form2) {
    const near2 = g.w / 100;
    const thin = rules(runs(g, false, 1, 6), g.h, g.w, near2, g.h * 0.12);
    const key = form2.thick ?? form2.cols.length - 2;
    const heavy = form2.thick === void 0 ? thin : rules(runs(g, false, 5, Math.round(g.w / 75)), g.h, g.w, near2, g.h * 0.1).slice(0, 4);
    const inner = form2.cols.map((_, i) => i).slice(1, -1);
    let best = null;
    for (const t of heavy) {
      for (const a of thin) {
        const scale = (t.at - a.at) / (form2.cols[key] - form2.cols[1]);
        if (scale < g.w * (form2.least ?? 0.3) || scale > g.w) continue;
        const want = (i) => a.at + form2.cols[i] * scale;
        const pick = form2.cols.map((_, i) => i === key ? t : i === 1 ? a : thin.filter((l2) => Math.abs(l2.at - want(i)) < 0.035 * scale).sort((x, y) => y.votes - x.votes)[0]);
        if (inner.some((i) => !pick[i])) continue;
        const score = inner.reduce((s5, i) => s5 + Math.min(pick[i].votes, g.h) / g.h - 2 * Math.abs(pick[i].at - want(i)) / scale, 0);
        if (best && best.score >= score) continue;
        const [l, r] = [pick[1], pick[form2.cols.length - 2]];
        pick[0] ??= { at: want(0), slope: l.slope, votes: 0 };
        pick[form2.cols.length - 1] ??= { at: want(form2.cols.length - 1), slope: r.slope, votes: 0 };
        best = { cols: pick, score };
      }
    }
    return best?.cols ?? null;
  }
  var mid = (ns) => [...ns].sort((a, b) => a - b)[ns.length >> 1];
  function rowRules(g, cols) {
    const l = Math.max(0, cols[0].at), r = Math.min(g.w, cols.at(-1).at), x0 = l + (r - l) * 0.2, x1 = r - (r - l) * 0.2, span = x1 - x0;
    const all = runs(g, true, 1, 7), pts = [];
    for (let i = 0; i < all.length; i += 2) if (all[i] >= x0 && all[i] <= x1) pts.push(all[i], all[i + 1]);
    const strong = rules(pts, g.w, g.h, g.h / 130, span * 0.28);
    const sure = [0.6, 0.4].map((part) => strong.filter((l2) => l2.votes > span * part).sort((a, b) => a.at - b.at)).find((ls) => ls.length >= 5);
    if (!sure) return [];
    const usual = mid(sure.slice(1).map((l2, i) => l2.at - sure[i].at));
    const walk = (from, dir2) => {
      const out = [];
      let cur = from, step = usual;
      for (; ; ) {
        const next = (lo, hi, lean) => strong.filter((l2) => {
          const d2 = (l2.at - cur.at) * dir2;
          return d2 > lo * step && d2 <= hi * step && Math.abs(l2.slope - cur.slope) <= lean;
        }).sort((a, b) => b.votes - a.votes)[0];
        const got = next(0.6, 1.5, 0.014) ?? next(1.5, 3.4, 0.024);
        if (!got) return out;
        const d = Math.abs(got.at - cur.at), n = d > 1.5 * step ? Math.round(d / step) : 1;
        for (let k = 1; k < n; k++) out.push({ at: cur.at + (got.at - cur.at) * k / n, slope: cur.slope + (got.slope - cur.slope) * k / n, votes: 0 });
        out.push(got);
        cur = got;
        step = 0.7 * step + 0.3 * d / n;
      }
    };
    const ink = (ls) => ls.reduce((n, l2) => n + l2.votes, 0), walked = /* @__PURE__ */ new Set();
    let best = [];
    for (const l2 of strong) {
      if (walked.has(l2)) continue;
      const got = [...walk(l2, -1).reverse(), l2, ...walk(l2, 1)];
      for (const g2 of got) walked.add(g2);
      if (!best.length || got.length >= 10 && ink(got) > ink(best)) best = got;
    }
    return best;
  }
  function alongSides(g, at, rows, from, tall) {
    const ruled = new Array(rows.length - 1).fill(0);
    for (let c = 0; c < at[0].length; c++) {
      const high = (r) => Math.max(1, Math.round(at[r + 1][c].y - at[r][c].y));
      const ink = (r, d0, d1) => {
        const a = at[r][c], b = at[r + 1][c], n = high(r);
        let on = 0;
        for (let k = 0; k < n; k++) {
          const x = Math.round(a.x + (b.x + d1 - a.x - d0) * k / n + d0), y = Math.round(a.y + k);
          if (x > 0 && x < g.w - 1 && y >= 0 && y < g.h && Math.min(g.v[y * g.w + x - 1], g.v[y * g.w + x], g.v[y * g.w + x + 1]) < INK) on++;
        }
        return on / n;
      };
      const follow = (r, d0, inked2) => {
        let best = d0, top = inked2(d0);
        for (let k = 1, reach = tall ? Math.max(4, Math.round(high(r) * 0.12)) : 4; k <= reach; k++) for (const d of [d0 - k, d0 + k]) {
          const n = inked2(d);
          if (n > top + 0.05) {
            top = n;
            best = d;
          }
        }
        if (top > 0.6) ruled[r]++;
        return top > 0.7 ? best : d0;
      };
      const head = [], foot = [], last = rows.length - 2;
      head[from] = foot[from] = follow(from, 0, (d) => ink(from, d, d));
      for (let r = from + 1; r <= last; r++) {
        foot[r] = follow(r, foot[r - 1], (d) => ink(r, tall ? foot[r - 1] : d, d));
        head[r] = tall ? foot[r - 1] : foot[r];
      }
      for (let r = from - 1; r >= 0; r--) {
        head[r] = follow(r, head[r + 1], (d) => ink(r, d, tall ? head[r + 1] : d));
        foot[r] = tall ? head[r + 1] : head[r];
      }
      for (let r = 0; r < rows.length; r++) {
        const m = r === 0 ? head[0] : r > last ? foot[last] : (foot[r - 1] + head[r]) / 2;
        at[r][c] = { x: at[r][c].x + m, y: at[r][c].y + rows[r].slope * m };
      }
    }
    return ruled;
  }
  function settle(g, cols, rows, tall = false) {
    const reach = Math.round(g.h / 240), half = Math.round(g.w / 60), side = Math.round(g.h / 400), centre = cols.length >> 1;
    const lines = rows.map((r) => {
      const pts = cols.map((c) => {
        const x = (c.at + c.slope * (r.at - r.slope * g.w / 2 - g.h / 2)) / (1 - c.slope * r.slope);
        return { x, y: r.at + r.slope * (x - g.w / 2) };
      });
      const on = (x, y) => {
        if (x < 0 || x >= g.w || y < side || y >= g.h - side) return false;
        const i = y * g.w + x, v = g.v[i] + 0.1;
        return v < INK + 0.1 && g.v[i - side * g.w] > v && g.v[i + side * g.w] > v;
      };
      const left = pts[0].x, right = pts.at(-1).x;
      const slide = (x, guess, lean, reach2) => {
        const from2 = Math.ceil(Math.max(left, 0, x - half)), to = Math.floor(Math.min(right, g.w - 1, x + half));
        if (to - from2 < half * 0.6) return null;
        let best = guess, most4 = 0;
        for (let k = 0; k <= reach2; k++) {
          for (const d of k ? [guess - k, guess + k] : [guess]) {
            let n = 0;
            for (let u = from2; u <= to; u++) if (on(u, Math.round(r.at + r.slope * (u - g.w / 2) + d + lean * (u - x)))) n++;
            if (n > most4) {
              most4 = n;
              best = d;
            }
          }
        }
        return most4 > (to - from2 + 1) * 0.62 ? best : null;
      };
      const move = new Array(cols.length).fill(0), sure = new Array(cols.length).fill(false);
      const mid0 = slide(pts[centre].x, 0, 0, reach);
      move[centre] = mid0 ?? 0;
      sure[centre] = mid0 !== null;
      for (const dir2 of [-1, 1]) {
        let lean = 0, m = move[centre];
        for (let i = centre + dir2; i >= 0 && i < cols.length; i += dir2) {
          const x0 = pts[i - dir2].x, run = pts[i].x - x0, n = Math.ceil(Math.abs(run) / half);
          for (let k = 1; k <= n; k++) {
            const guess = m + lean * run / n, got = slide(x0 + run * k / n, guess, lean, 3);
            if (got !== null) lean = 0.8 * lean + 0.2 * (got - m) / (run / n);
            m = got ?? guess;
            sure[i] = got !== null;
          }
          move[i] = m;
        }
      }
      return pts.map((p, i) => ({ x: p.x, straight: p.y, bend: move[i], sure: sure[i] }));
    });
    const at = lines.map((row, r) => {
      const est = row.map((p, i) => {
        const round = [-3, -2, -1, 1, 2, 3].map((d) => r + d).filter((k) => lines[k]), seen2 = round.filter((k) => lines[k][i].sure);
        const near2 = seen2.length > 1 ? seen2 : round, says = [];
        for (const a of near2) for (const b of near2) if (b > a) says.push(lines[a][i].bend + (lines[b][i].bend - lines[a][i].bend) * (r - a) / (b - a));
        return says.length ? mid(says) : p.bend;
      });
      const off = row.map((p, i) => p.sure ? p.bend - est[i] : NaN).filter((d) => !Number.isNaN(d)), shift2 = off.length >= 3 ? mid(off) : 0;
      return row.map((p, i) => ({ x: p.x, y: p.straight + (p.sure && Math.abs(p.bend - est[i] - shift2) <= side ? p.bend : est[i] + shift2) }));
    });
    const from = Math.min(rows.length >> 1, rows.length - 2), ruled = alongSides(g, at, rows, from, tall);
    const real = (r) => ruled[r] >= cols.length * 0.6;
    let first = from, last = from;
    while (first > 0 && (real(first - 1) || first > 1 && real(first - 2) && ruled[first - 1] >= cols.length * 0.4)) first--;
    while (last < rows.length - 2 && (real(last + 1) || last < rows.length - 3 && real(last + 2) && ruled[last + 1] >= cols.length * 0.4)) last++;
    return { at: at.slice(first, last + 2) };
  }
  function findGrid(g, form2) {
    const cols = columns(g, form2);
    if (!cols) return null;
    const rows = rowRules(g, cols);
    if (rows.length < 5) return null;
    const grid = settle(g, cols, rows);
    return grid.at.length >= 5 ? grid : null;
  }
  function cellAt(f, g, r, c, height) {
    const a = g.at[r][c], b = g.at[r][c + 1], d = g.at[r + 1][c], e = g.at[r + 1][c + 1];
    const tall = (Math.hypot(d.x - a.x, d.y - a.y) + Math.hypot(e.x - b.x, e.y - b.y)) / 2;
    const wide = (Math.hypot(b.x - a.x, b.y - a.y) + Math.hypot(e.x - d.x, e.y - d.y)) / 2;
    const w = Math.max(1, Math.round(wide * height / tall)), v = new Float32Array(w * height);
    for (let y = 0; y < height; y++) {
      const q = (y + 0.5) / height;
      for (let x = 0; x < w; x++) {
        const p = (x + 0.5) / w;
        const sx = (1 - q) * ((1 - p) * a.x + p * b.x) + q * ((1 - p) * d.x + p * e.x);
        const sy = (1 - q) * ((1 - p) * a.y + p * b.y) + q * ((1 - p) * d.y + p * e.y);
        const ix = Math.floor(sx), iy = Math.floor(sy), fx = sx - ix, fy = sy - iy;
        if (ix < 0 || iy < 0 || ix >= f.w - 1 || iy >= f.h - 1) {
          v[y * w + x] = 1;
          continue;
        }
        const i = iy * f.w + ix;
        v[y * w + x] = (1 - fy) * ((1 - fx) * f.v[i] + fx * f.v[i + 1]) + fy * ((1 - fx) * f.v[i + f.w] + fx * f.v[i + f.w + 1]);
      }
    }
    return { w, h: height, v };
  }
  var BELOW = 8;
  function belowTable(g) {
    const last = g.at.at(-1), n = Math.min(6, g.at.length - 1), up = g.at.at(-1 - n), wide = last[1].x - last[0].x;
    const row = (c, k, left = 0) => {
      const p = last[c], q = up[c], tilt = (last[5].y - last[0].y) / (last[5].x - last[0].x);
      return { x: p.x + (p.x - q.x) / n * k - left, y: p.y + (p.y - q.y) / n * k - left * tilt };
    };
    return { at: [0.1, 0.1 + BELOW].map((k) => [row(0, k, wide / 2), row(5, k)]) };
  }
  var inside = (c) => ({ x0: Math.round(c.h * 0.1), x1: c.w - Math.round(c.h * 0.1), y0: Math.round(c.h * 0.1), y1: c.h - Math.round(c.h * 0.1) });
  function struck(c) {
    const { x0, x1, y0, y1 } = inside(c);
    let on = 0;
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) if (c.v[y * c.w + x] < 0.75) on++;
    return on > 0.45 * Math.max(1, (x1 - x0) * (y1 - y0));
  }
  var PEN = 0.62;
  function hasX(c, row = c.h) {
    if (struck(c)) return false;
    const { x0, x1, y0, y1 } = inside(c), seen2 = new Uint8Array(c.w * c.h);
    for (let s5 = y0 * c.w + x0; s5 < y1 * c.w; s5++) {
      if (seen2[s5] || c.v[s5] >= PEN || s5 % c.w < x0 || s5 % c.w >= x1) continue;
      let l = c.w, r = 0, t = c.h, b = 0;
      const blob = [s5];
      seen2[s5] = 1;
      for (let i = 0; i < blob.length; i++) {
        const x = blob[i] % c.w, y = (blob[i] - x) / c.w;
        l = Math.min(l, x);
        r = Math.max(r, x);
        t = Math.min(t, y);
        b = Math.max(b, y);
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx, ny = y + dy, n = ny * c.w + nx;
          if (nx >= x0 && nx < x1 && ny >= y0 && ny < y1 && !seen2[n] && c.v[n] < PEN) {
            seen2[n] = 1;
            blob.push(n);
          }
        }
      }
      const w = r - l + 1, h2 = b - t + 1;
      if (h2 < row * 0.16 || w < row * 0.12 || w > h2 * 2.2 || h2 > w * 2.2) continue;
      const on = new Float32Array(25), all = new Float32Array(25);
      const own = new Set(blob);
      for (let y = t; y <= b; y++) for (let x = l; x <= r; x++) {
        const k = Math.min(4, Math.floor((y - t) * 5 / h2)) * 5 + Math.min(4, Math.floor((x - l) * 5 / w));
        all[k]++;
        if (own.has(y * c.w + x)) on[k]++;
      }
      const full = (ks) => ks.map((k) => on[k] / Math.max(1, all[k]));
      const cross = full([0, 4, 6, 8, 12, 16, 18, 20, 24]), sides = full([2, 10, 14, 22]);
      const mean = (ns) => ns.reduce((a, v) => a + v, 0) / ns.length;
      if (cross.filter((v) => v > 0.12).length >= 8 && cross[4] > 0.3 && mean(sides) < 0.16) return true;
      const both2 = [[0, 2, 4, 6, 8], [1, 3, 4, 5, 7]].every((d) => d.filter((k) => cross[k] > 0.08).length >= 3);
      if (both2 && l > x0 && r < x1 - 1 && h2 > row * 0.4 && cross[4] > 0.25 && mean(cross) > 0.18 && mean(sides) < 0.18 && sides.filter((v) => v > 0.1).length <= 2) return true;
    }
    return false;
  }
  function hasXAt(f, g, r, c) {
    const tall = (k) => g.at[k + 1][c].y - g.at[k][c].y, usual = mid(g.at.slice(1).map((_, k) => tall(k)));
    return hasX(cellAt(f, g, r, c, Math.round(64 * Math.max(1, Math.min(4, tall(r) / usual)))), 64);
  }
  function leftOf(c, part) {
    const w = Math.max(1, Math.round(c.w * part)), v = new Float32Array(w * c.h);
    for (let y = 0; y < c.h; y++) v.set(c.v.subarray(y * c.w, y * c.w + w), y * w);
    return { w, h: c.h, v };
  }
  function inked(c) {
    const m = Math.round(c.h * 0.16);
    let on = 0;
    for (let y = m; y < c.h - m; y++) for (let x = m; x < c.w - m; x++) if (c.v[y * c.w + x] < 0.86) on++;
    return on > c.h * 1.5;
  }
  function crossed(c) {
    let lines = 0;
    for (let y = Math.round(c.h * 0.15); y < c.h * 0.86; y++) {
      let run = 0, best = 0;
      for (let x = 0; x < c.w; x++) {
        run = c.v[y * c.w + x] < PEN ? run + 1 : 0;
        best = Math.max(best, run);
      }
      if (best > c.h * 0.8) lines++;
    }
    return lines >= 3;
  }
  function band(f, p, q, across, lo, hi) {
    const side = Math.round(f.h / 170), n = 48;
    const level = (d) => {
      let sum = 0, seen2 = 0;
      for (let k = 0; k < n; k++) for (let t = -2; t <= 2; t += 2) {
        const e = d + t, x = Math.round(p.x + (q.x - p.x) * k / n + (across === "x" ? e : 0)), y = Math.round(p.y + (q.y - p.y) * k / n + (across === "y" ? e : 0));
        if (x >= 0 && y >= 0 && x < f.w && y < f.h) {
          sum += f.v[y * f.w + x];
          seen2++;
        }
      }
      return seen2 > n ? sum / seen2 : 1;
    };
    let best = { d: 0, dark: 0 };
    for (let d = Math.round(lo); d <= hi; d++) {
      const dark = Math.min(level(d - side), level(d + side)) - level(d);
      if (dark > best.dark) best = { d, dark };
    }
    return best;
  }
  var FAINT = 0.025;
  function moreRows(f, g, most4 = 16) {
    if (g.at.length < 10) return g;
    const at = g.at.slice(0, -4);
    for (let k = 0; k < most4; k++) {
      const last = at.at(-1), up = at.at(-4), go2 = last.map((p, c) => ({ x: p.x + (p.x - up[c].x) / 3, y: p.y + (p.y - up[c].y) / 3 }));
      const tall = go2[1].y - last[1].y;
      if (go2[1].y > f.h - 4) break;
      const x1 = band(f, last[1], { x: go2[1].x, y: go2[1].y - tall * 0.15 }, "x", -tall * 0.2, tall * 0.2), x2 = band(f, last[2], { x: go2[2].x, y: go2[2].y - tall * 0.15 }, "x", -tall * 0.2, tall * 0.2);
      if (x1.dark < FAINT && x2.dark < FAINT) break;
      const x0 = band(f, last[0], go2[0], "x", -tall * 0.25, tall * 0.25);
      const move = [x0.dark >= FAINT ? x0.d : 0, x1.dark >= FAINT ? x1.d : 0, x2.dark >= FAINT ? x2.d : 0];
      const next = go2.map((p, c) => ({ x: p.x + (move[c] ?? move[2]), y: p.y }));
      const half = { x: (next[0].x + next[1].x) / 2, y: (next[0].y + next[1].y) / 2 };
      const y1 = band(f, half, next[2], "y", -tall * 0.25, tall * 0.4), dy = y1.dark >= FAINT ? y1.d : 0;
      for (const p of next) p.y += dy;
      const y0 = band(f, next[0], half, "y", -tall * 0.12, tall * 0.12);
      if (y0.dark >= FAINT) next[0].y += y0.d;
      at.push(next);
    }
    return at.length >= g.at.length - 1 ? { ...g, at } : g;
  }
  function ticked(c) {
    const from = Math.floor(c.w * 0.7), w = c.w - from, v = new Float32Array(w * c.h), m = Math.round(c.h * 0.05);
    for (let x = 0; x < w; x++) {
      let on = 0;
      for (let y = 0; y < c.h; y++) {
        v[y * w + x] = c.v[y * c.w + from + x];
        if (v[y * w + x] < INK) on++;
      }
      if (on > c.h * 0.85) for (let y = 0; y < c.h; y++) v[y * w + x] = 1;
    }
    let n = 0, top = c.h, foot = 0;
    for (let y = m; y < c.h - m; y++) for (let x = 0; x < w - m * 2; x++) if (v[y * w + x] < PEN) {
      n++;
      top = Math.min(top, y);
      foot = Math.max(foot, y);
    }
    return n > c.h && foot - top > c.h * 0.2 && !hasX({ w, h: c.h, v });
  }
  function empty(c) {
    const { x0, x1, y0, y1 } = inside(c);
    let on = 0;
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) if (c.v[y * c.w + x] < PEN) on++;
    return on < c.h * 0.6;
  }
  function unruled(c) {
    const v = c.v.slice(), off = Math.round(c.h / 14), keep = 2;
    const thin = (x, y) => {
      const p = c.v[y * c.w + x];
      return p < INK && (y < off || c.v[(y - off) * c.w + x] > p + 0.1) && (y >= c.h - off || c.v[(y + off) * c.w + x] > p + 0.1);
    };
    for (let y = 0; y < c.h; y++) {
      for (let x = 0, from = -1, gap = 0; x <= c.w; x++) {
        if (x < c.w && thin(x, y)) {
          if (from < 0) from = x;
          gap = 0;
          continue;
        }
        if (from < 0 || x < c.w && ++gap <= keep) continue;
        if (x - gap - from >= Math.min(c.h, c.w * 0.6)) {
          for (let dy = -2; dy <= 2; dy++) if (y + dy >= 0 && y + dy < c.h) v.fill(1, (y + dy) * c.w + from, (y + dy) * c.w + Math.min(x, c.w));
        }
        from = -1;
        gap = 0;
      }
    }
    for (let x = 0; x < c.w; x++) {
      if (x > off * 2 && x < c.w - 1 - off * 2) continue;
      let on = 0;
      for (let y = 0; y < c.h; y++) if (c.v[y * c.w + x] < INK) on++;
      if (on > c.h * 0.8) {
        for (let y = 0; y < c.h; y++) for (let dx = -1; dx <= 1; dx++) if (x + dx >= 0 && x + dx < c.w) v[y * c.w + x + dx] = 1;
      }
    }
    return v;
  }
  var GAP = 28;
  function sheetOf(cells, contrast = "plain") {
    const [black, span] = contrast === "strong" ? [0.55, 0.35] : [0.3, 0.45];
    const ch = cells[0].h, w = Math.max(...cells.map((c) => c.w)) + GAP * 2, h2 = cells.length * (ch + GAP) + GAP;
    const v = new Uint8Array(w * h2).fill(255), m = Math.round(ch * 0.05);
    cells.forEach((c, i) => {
      const ink = unruled(c);
      for (let y = m; y < ch - m; y++) {
        for (let x = m; x < c.w - m; x++) v[(GAP + i * (ch + GAP) + y) * w + GAP + x] = Math.max(0, Math.min(255, (ink[y * c.w + x] - black) / span * 255));
      }
    });
    return { w, h: h2, v };
  }
  function plainSheet(c, [black, span]) {
    const w = c.w + GAP * 2, h2 = c.h + GAP * 2, v = new Uint8Array(w * h2).fill(255);
    for (let y = 0; y < c.h; y++) for (let x = 0; x < c.w; x++) v[(GAP + y) * w + GAP + x] = Math.max(0, Math.min(255, (c.v[y * c.w + x] - black) / span * 255));
    return { w, h: h2, v };
  }
  var boxOf = (y, height, count2) => Math.max(0, Math.min(count2 - 1, Math.floor((y - GAP / 2) / (height + GAP))));
  function findBoard(g) {
    const v = rules(runs(g, false, 1, 6), g.h, g.w, g.w / 60, g.h * 0.12).slice(0, 24);
    const within = (lo, hi) => v.filter((l) => l.at >= lo && l.at <= hi).sort((a, b) => b.votes - a.votes)[0];
    let best = null;
    for (const pet of v) {
      for (const act of v) {
        const wide2 = act.at - pet.at;
        if (wide2 < g.w * 0.4) continue;
        const own = within(pet.at + 0.38 * wide2, pet.at + 0.66 * wide2), suite = within(pet.at + 0.8 * wide2, pet.at + 0.91 * wide2);
        if (!own || !suite) continue;
        const four = [pet, own, suite, act], usual = mid(four.map((l) => l.votes));
        if (v.some((l) => l.at > pet.at && l.at < act.at && !four.includes(l) && l.votes > usual * 0.65)) continue;
        const left = within(pet.at - 0.21 * wide2, pet.at - 0.09 * wide2), right = within(act.at + 0.065 * wide2, act.at + 0.13 * wide2);
        const score = [...four, left, right].reduce((n, l) => n + (l?.votes ?? 0), 0);
        if (best && best.score >= score) continue;
        best = { wide: wide2, score, cols: [left ?? { at: pet.at - 0.16 * wide2, slope: pet.slope, votes: 0 }, ...four, right ?? { at: act.at + 0.1 * wide2, slope: act.slope, votes: 0 }] };
      }
    }
    if (!best) return null;
    const { cols, wide } = best, x0 = Math.max(0, cols[1].at), x1 = Math.min(g.w, cols[5].at), all = runs(g, true, 1, 6), pts = [];
    for (let i = 0; i < all.length; i += 2) if (all[i] >= x0 && all[i] <= x1) pts.push(all[i], all[i + 1]);
    const rows = rules(pts, g.w, g.h, wide * 0.04, (x1 - x0) * 0.8).sort((a, b) => a.at - b.at);
    if (rows.length < 2) return null;
    const { at } = settle(g, cols, rows, true);
    if (at.length < 2) return null;
    const beyond = (end, prior, dir2) => {
      const lean = end.map((p, c) => (p.x - prior[c].x) / Math.max(1, Math.abs(p.y - prior[c].y)));
      const inked2 = (c, d) => {
        const x = Math.round(end[c].x + lean[c] * d), y = Math.round(end[c].y + dir2 * d);
        if (x < 6 || x >= g.w - 6 || y < 0 || y >= g.h) return false;
        for (let k = -6; k <= 6; k++) if (g.v[y * g.w + x + k] < 0.9) return true;
        return false;
      };
      const step = Math.max(4, Math.round(wide * 0.02));
      let far = 0;
      for (let d = step; d < wide * 0.2; d += step) {
        const on = [1, 2, 3, 4].filter((c) => {
          let n = 0;
          for (let k = 0; k < step; k++) if (inked2(c, d + k)) n++;
          return n > step * 0.75;
        }).length;
        if (on < (far ? 2 : 3)) break;
        far = d + step;
      }
      return far > wide * 0.05 ? [end.map((p, c) => ({ x: p.x + lean[c] * far, y: p.y + dir2 * far }))] : [];
    };
    const above = beyond(at[0], at[1], -1), below = beyond(at.at(-1), at.at(-2), 1);
    return { at: [...above, ...at, ...below], ...below.length ? { more: true } : {} };
  }
  function stackOf(cells, edge = 0, [black, span] = [0.35, 0.55]) {
    const w = Math.max(...cells.map((c) => c.w)) + GAP * 2, tops = [];
    let h2 = GAP;
    for (const c of cells) {
      tops.push(h2);
      h2 += c.h + GAP;
    }
    const v = new Uint8Array(w * h2).fill(255);
    cells.forEach((c, i) => {
      for (let y = edge; y < c.h - edge; y++) {
        for (let x = edge; x < c.w - edge; x++) v[(tops[i] + y) * w + GAP + x] = Math.max(0, Math.min(255, (c.v[y * c.w + x] - black) / span * 255));
      }
    });
    return { w, h: h2, v, boxAt: (y) => Math.max(0, tops.findLastIndex((t) => t - GAP / 2 <= y)) };
  }
  function rowArea(g, r, k, w, h2) {
    const ps = [...g.at[r], ...g.at[r + 1]], x0 = Math.max(0, Math.floor(Math.min(...ps.map((p) => p.x)) * k) - 4), y0 = Math.max(0, Math.floor(Math.min(...ps.map((p) => p.y)) * k) - 4);
    return { x: x0, y: y0, w: Math.min(w, Math.ceil(Math.max(...ps.map((p) => p.x)) * k) + 4) - x0, h: Math.min(h2, Math.ceil(Math.max(...ps.map((p) => p.y)) * k) + 4) - y0 };
  }
  function areaCell(f, g, r, c, k, from, zoom) {
    const at = [g.at[r], g.at[r + 1]].map((row) => row.map((p) => ({ x: p.x * k - from.x, y: p.y * k - from.y })));
    const tall = (at[1][c].y - at[0][c].y + at[1][c + 1].y - at[0][c + 1].y) / 2;
    return cellAt(f, { at }, 0, c, Math.max(8, Math.round(tall * zoom)));
  }
  function headOf(c, edge, tall) {
    const dark = (y, than) => {
      let on = 0;
      for (let x = edge; x < c.w - edge; x++) if (c.v[y * c.w + x] < than) on++;
      return on;
    };
    const inked2 = (y) => dark(y, PEN) > c.w * 0.015;
    let top = 0, end = 0, gap = 0;
    for (let y = 0; y < c.h; y++) {
      if (inked2(y)) {
        if (gap || !end) {
          if (end - top < edge) top = y;
        }
        end = y + 1;
        gap = 0;
      } else if (end && ++gap > edge / 3 && end - top >= edge) break;
    }
    for (let k = 0; k < edge && top > 0 && dark(top - 1, INK) > 2; k++) top--;
    const from = Math.max(0, top - Math.round(edge / 4)), h2 = Math.max(1, Math.min(c.h, end + Math.round(edge / 4), from + tall) - from);
    const v = new Float32Array(c.w * (h2 + edge * 2)).fill(2);
    v.set(c.v.subarray(from * c.w, (from + h2) * c.w), edge * c.w);
    return { w: c.w, h: h2 + edge * 2, v };
  }

  // src/core/boardread.ts
  var TITLE4 = /^[A-Z][a-z]+(?:[A-Z][a-z]+)?$/;
  var isName2 = (w) => TITLE4.test(w) && !FORM.has(w.toLowerCase());
  var flat = (t) => t.replace(/\s\/\s|\n/g, " ").replace(/\s+/g, " ").trim();
  function petAt(t) {
    const m = t.match(/^[^A-Za-z]*(?:[A-Za-z0-9]{1,2}[^A-Za-z]+)??([A-Z][A-Za-z]+)(.*)$/);
    if (!m || !isName2(m[1])) return null;
    const next = m[2].match(/^\s+([A-Z][a-z]+)\s*(.?)/), both2 = next && isName2(next[1]) ? `${m[1]} ${next[1]}` : void 0;
    return { one: m[1], ...both2 ? { two: both2 } : {}, words: both2 && (next[2] === "" || next[2] === "(") ? both2 : m[1] };
  }
  var SECOND = /,\s*([A-Z][a-z]+(?:\s[A-Z][a-z]+)?\s*\(\s*(?:[Ss]enior|Smalls|Bigs|Either|PPS|Manager|1st|Add).*)$/;
  var PLAIN = /^([^A-Za-z]*[A-Z][A-Za-z]+(?:\s[A-Z][a-z]+)?\s*(?:[({[][^(){}[\]]*[)}\]]\s*)*),\s*([A-Z][a-z]+)(?:\s[A-Z][a-z]+)?\s*(?:[({[].*|[^A-Za-z]*)$/;
  var COLOUR = /^(?:Black|White|Brown|Tan|Gr[ae]y|Red|Blue|Cream|Golden|Yellow|Brindle|Merle)$/;
  function secondAt(t) {
    const at = t.search(SECOND), m = at < 0 ? t.match(PLAIN) : null;
    return m && isName2(m[2]) && !COLOUR.test(m[2]) ? m[1].length : at;
  }
  var GROUP = /[({[]\s*(?:smalls|bigs|either)\b/i;
  var MH = /manager\W*h|\bhandle\b/i;
  function familyLetter(t) {
    for (const l of t.split(/\s\/\s|\n/).slice(0, 2)) {
      const m = l.match(/^[^A-Za-z]*([A-Z])[A-Za-z'’]+(?:[/ -][A-Z][A-Za-z'’]+)*\s*(?:,|[.;]\s*[A-Z])/);
      if (m) return m[1];
    }
    return void 0;
  }
  var NUM = String.raw`([0-9IlOo|]{1,3})[\s.,'~_-]*$`;
  var number = (t) => /^[1Il|]{2,3}$/.test(t) && t !== "11" ? 0 : Number((t.length === 3 ? t.replace(/[1Il|]{2}/, "1") : t).replace(/[Il|]/g, "1").replace(/[Oo]/g, "0"));
  var UNCLEAR = "?";
  function runOf(text, sides) {
    const t = flat(text), [one = "", two2 = ""] = t.match(/[A-Za-z]{2,}/g) ?? [];
    const fits = (s6, n2) => n2 > 0 && n2 <= (s6.count ?? 99) ? `${s6.name} ${n2}` : UNCLEAR;
    for (const s6 of sides) {
      const ward = `(?<![A-Z])${s6.name.replace(/[^A-Z0-9]/g, ".")}[\\s.:-]*`, m = t.match(new RegExp(ward + NUM));
      if (m) return fits(s6, number(m[1]));
      if (new RegExp(`${ward}[^\\s]{1,3}\\W*$`).test(t)) return UNCLEAR;
    }
    const n = t.match(new RegExp(`\\s${NUM}`));
    const s5 = n && two2 ? sides.find((x) => x.name.length > 3 && `${one.slice(0, x.name.length - 1)}${two2[0]}`.toUpperCase() === x.name) : void 0;
    return s5 ? fits(s5, number(n[1])) : void 0;
  }
  function runFrom(suite, sides) {
    const runs2 = suite.map((t) => runOf(t, sides)), top = most2(runs2), clear = runs2.filter((r) => r !== UNCLEAR), split = close(clear);
    if (top) return { run: top === UNCLEAR ? void 0 : top, split };
    const run = most2(clear), same2 = run && new RegExp(`[A-Z]${run.split(" ")[1]}\\W*$`);
    return { run: same2 && clear.filter((r) => r === run).length * 2 >= runs2.length && suite.some((t, i) => runs2[i] === UNCLEAR && same2.test(flat(t))) ? run : void 0, split };
  }
  var close = (all, least = 1) => {
    const [a, b] = [...new Set(all)].filter((v) => v).map((v) => all.filter((x) => x === v).length).sort((x, y) => y - x);
    return !!b && b >= least && a <= b * 2;
  };
  var count = (all, re) => all.filter((t) => re.test(t)).length;
  var isBoard = (boxes) => boxes.some((b) => count(b.action, /\bchec?k?\b|\bout\b/i) > 0);
  function readBoard(boxes, dogs, wards) {
    const known = [...dogs];
    const sides = wards.map((s5) => typeof s5 === "string" ? { name: s5 } : s5).sort((a, b) => b.name.length - a.name.length);
    const out = { rows: [], cats: 0, unread: 0 };
    for (const b of boxes) {
      if (b.pets.some((t) => /pet\W*s?\W*name|click\s*to/i.test(t)) || ![...b.pets, ...b.owner].some((t) => /[A-Za-z]{2}/.test(t))) continue;
      const outs = count(b.action, /\b(?:out|ou|qu[it]?|cut)\b/i), ins = count(b.action, /\b(?:in|lo)\b/i);
      const arriving = b.when.some((t) => /\bA\w{2,6}n[gq]\b/.test(t)), leaving = !arriving && b.when.some((t) => /\bLea|aving\b/.test(t));
      const here = outs === ins ? !arriving : outs > ins;
      if (b.suite.some((t) => /\bcat\b|condo/i.test(t))) {
        if (here) out.cats++;
        continue;
      }
      const letter = most2(b.owner.map(familyLetter)) ?? "";
      const { run, split } = runFrom(b.suite, sides);
      const time = most2(b.when.map((t) => {
        const m = t.match(/(\d{1,2})[:.]?(\d{2})\s*([AP])\.?\s*M/i);
        return m ? noteTime(`${m[1]}:${m[2]}${m[3]}m`) : void 0;
      }));
      const mh = b.pets.some((t) => MH.test(t));
      const parts = b.pets.map(flat).map((t) => {
        const at = secondAt(t);
        return at < 0 ? [t] : [t.slice(0, at), t.slice(at + 1).trim()];
      });
      const two2 = parts.filter((p) => p[1]).length * 2 >= parts.length;
      for (const k of two2 ? [0, 1] : [0]) {
        const texts = two2 ? parts.map((p) => p[k] ?? "") : b.pets.map(flat);
        const who = nameFrom(texts.map(petAt).filter((p) => !!p), texts.length, letter, known);
        if (!who) {
          out.unread++;
          continue;
        }
        out.rows.push({
          ...who,
          letter,
          ...run ? { run } : {},
          ...split ? { split } : {},
          here,
          mh,
          group: texts.some((t) => GROUP.test(t)),
          ...arriving && time ? { arrive: time } : {},
          ...leaving && time ? { leave: time } : {},
          ...leaving && !time ? { leaving: true } : {}
        });
      }
    }
    return out;
  }
  function nameFrom(pets, reads, letter, known) {
    if (!pets.length) return null;
    const same2 = (n, d) => d.name.toLowerCase() === n.toLowerCase();
    const spelled = pets.flatMap((p) => [p.two, p.words, p.one]).filter((n) => !!n);
    if (!letter) return { name: pets[0].words, dogs: known.filter((d) => spelled.some((n) => same2(n, d))).map((d) => d.id), sure: false };
    const mine = known.filter((d) => d.letter.toUpperCase() === letter);
    const exact = spelled.find((n) => mine.some((d) => same2(n, d)));
    if (exact) return { name: exact, dogs: mine.filter((d) => same2(exact, d)).map((d) => d.id), sure: true };
    const near2 = spelled.find((n) => matchDog(n, letter, mine).length);
    if (near2) return { name: near2, heard: near2, dogs: matchDog(near2, letter, mine), sure: true };
    const names2 = pets.map((p) => p.words), agreed = most2(names2);
    return { name: agreed ?? pets[0].words, dogs: [], sure: !!agreed && pets.filter((p) => p.words === agreed).length > Math.max(1, reads / 2) && !close(names2, 2) };
  }
  function mergeBoards(boards) {
    if (boards.length < 2) return boards[0] ?? { rows: [], cats: 0, unread: 0 };
    const score = (r) => (r.dogs.length === 1 ? 8 : 0) + (r.run ? 4 : 0) + (r.sure ? 2 : 0) + (r.here ? 1 : 0);
    const same2 = (a, b) => a.dogs.length === 1 && b.dogs.length === 1 && a.dogs[0] === b.dogs[0] || !!a.letter && a.name === b.name && a.letter === b.letter;
    const rows = [];
    for (const b of boards) for (const r of b.rows) {
      const at = rows.findIndex((o) => same2(o, r));
      if (at < 0) rows.push(r);
      else if (score(r) > score(rows[at])) rows[at] = r;
    }
    return { rows, cats: boards.reduce((n, b) => n + b.cats, 0), unread: boards.reduce((n, b) => n + b.unread, 0) };
  }
  function reviveBatch(items, w) {
    const live = (id) => {
      const d = w.dogs.get(id);
      return !!d && !d.archived;
    };
    return items.map((it) => {
      const choices = it.choices.filter(live);
      if (it.dog && live(it.dog)) return { ...it, choices };
      if (it.dog) return { ...it, dog: void 0, choices, on: false };
      return { ...it, choices };
    });
  }
  var MANAGER = /manager\s*handle/i;
  function isDog(it, dog, w) {
    const v = w.visits.get(dog), inNow = v && !v.homeAt ? v : void 0;
    it.dog = dog;
    it.group ||= inNow?.stay === "boarder" && inNow.group;
    const d = w.dogs.get(dog);
    it.mh ||= [d?.always, ...(d?.office ?? []).map((o) => o.text)].some((t) => MANAGER.test(t ?? ""));
    if (v?.homeAt) it.went = true;
    if (!inNow?.run || inNow.run === it.run) return;
    if (!it.run) {
      it.run = inNow.run;
      it.other = "Run from this phone. The list's run was not read.";
    } else if (inNow.runSince && dayOf(inNow.runSince) === w.day) {
      it.other = `list says ${it.run}`;
      it.run = inNow.run;
    } else it.other = `was in ${inNow.run}`;
  }
  var isIn2 = (it, now) => it.here && !it.went && !it.leaving && !(it.leave && it.leave <= now);
  function placeItems(b, w, now) {
    const out = [];
    for (const r of b.rows) {
      const dog = r.letter && r.dogs.length === 1 ? r.dogs[0] : void 0;
      if (out.some((o) => dog ? o.dog === dog : !o.dog && !!r.letter && o.name === r.name && o.letter === r.letter)) continue;
      const { dogs: known, ...rest } = r;
      const dogs = known.length || !r.letter ? known : archivedLike(w, r.name, r.letter);
      const it = { ...rest, choices: dogs, on: false };
      if (dog) isDog(it, dog, w);
      it.on = isIn2(it, now) && (!!dog || r.sure && !!r.letter && !dogs.length);
      out.push(it);
    }
    return out;
  }
  function placeBodies(items, w) {
    const out = [], done3 = /* @__PURE__ */ new Set();
    for (const it of items) {
      if (!it.on || !it.dog || done3.has(it.dog)) continue;
      done3.add(it.dog);
      const v = w.visits.get(it.dog), inNow = v && !v.homeAt ? v : void 0;
      if (!inNow || inNow.stay !== "boarder" || inNow.group !== it.group) out.push({ kind: "in", dog: it.dog, stay: "boarder", group: it.group });
      if (it.run && inNow?.run !== it.run) out.push({ kind: "place", dog: it.dog, run: it.run });
      const always = w.dogs.get(it.dog)?.always ?? "";
      if (it.mh && !MANAGER.test(always)) out.push({ kind: "note", dog: it.dog, keep: "always", text: always ? `Manager Handle. ${always}` : "Manager Handle" });
    }
    return out;
  }
  var boardCount = (b, t, whole) => t ? { list: t.here, read: b.rows.filter((r) => r.here).length + b.cats, whole } : null;

  // src/core/boardpages.ts
  var COLS = ["when", "pets", "owner", "suite", "action"];
  var ORDER = ["action", "when", "pets", "owner", "suite"];
  var DARK = [[1500, 0.1, 0.95], [2e3, 0.1, 0.95]];
  var MIDDLE = [[1500, 0.5, 0.5], [2e3, 0.5, 0.5]];
  var LIGHT = [[1500, 0.35, 0.55], [2e3, 0.35, 0.55]];
  var WAYS = {
    when: [DARK[0], MIDDLE[1], LIGHT[0]],
    owner: [DARK[0], MIDDLE[0], [1250, 0.5, 0.5], [1750, 0.35, 0.55]],
    action: [DARK[0], MIDDLE[1], LIGHT[0]],
    pets: [DARK[0], MIDDLE[0], DARK[1], MIDDLE[1], LIGHT[1]],
    suite: [...DARK, ...MIDDLE, ...LIGHT]
  };
  var SUITE = "ABCDEFGHJLMQSVacdegilmnorstuvy0123456789 ";
  function boardRow(g, r, k, w, h2, cut2) {
    const a = rowArea(g, r, k, w, h2);
    return { r, from: { x: a.x, y: a.y }, f: flatten(cut2(a.x, a.y, a.w, a.h), Math.round(Math.max(w, h2) / 30)) };
  }
  function* boardPages(g, rows, k) {
    const wide = (g.at[0][4].x - g.at[0][1].x) * k;
    for (const col of ORDER) {
      const c = COLS.indexOf(col);
      for (const [size, black, span] of WAYS[col]) {
        const edge = Math.round(size * 8e-3);
        const cells = rows.map(({ r, from, f }) => {
          const x = areaCell(f, g, r, c, k, from, size / wide);
          return col === "owner" ? headOf(x, edge, Math.round(size * 0.05)) : x;
        });
        yield { col, only: col === "suite" ? SUITE : "", mode: col === "owner" ? "4" : "6", ...stackOf(cells, edge, [black, span]) };
      }
    }
  }
  var PAGES = Object.values(WAYS).reduce((n, ws) => n + ws.length, 0);

  // src/core/daygrid.ts
  var mid2 = (ns) => [...ns].sort((a, b) => a - b)[ns.length >> 1];
  function rowsBetween(L, R2, level, h2) {
    const span = R2.at - L.at, pts = [];
    for (let i = 0; i < level.length; i += 2) {
      const x = level[i], y = level[i + 1], l = L.at + L.slope * (y - h2 / 2), r = R2.at + R2.slope * (y - h2 / 2);
      if (x > l + 4 && x < r - 4) pts.push(x - l, y);
    }
    const all = rules(pts, span, h2, h2 / 60, span * 0.55).sort((a, b) => a.at - b.at);
    if (all.length < 8) return null;
    const step = mid2(all.slice(1).map((r, i) => r.at - all[i].at)), rows = [];
    let even = 0;
    for (const r of all) {
      const last = rows.at(-1);
      if (!last) {
        rows.push(r);
        continue;
      }
      const d = r.at - last.at;
      if (d < step * 0.6) {
        if (r.votes > last.votes) rows[rows.length - 1] = r;
        continue;
      }
      if (Math.abs(d - step) < step * 0.25) even++;
      for (let k = 1, n = Math.round(d / step); k < n; k++) rows.push({ at: last.at + d * k / n, slope: last.slope + (r.slope - last.slope) * k / n, votes: 0 });
      rows.push(r);
    }
    if (even < all.length * 0.6 || step < span / 16 || step > span / 3) return null;
    if (rows[0].at - step > 0) rows.unshift({ ...rows[0], at: rows[0].at - step });
    return { at: rows.map((r) => [[L, 0], [R2, span]].map(([c, u]) => {
      const y = r.at + r.slope * (u - span / 2);
      return { x: c.at + c.slope * (y - h2 / 2), y };
    })) };
  }
  function middle({ w, h: h2, data }, g, r) {
    const [a, b] = g.at[r], [d, e] = g.at[r + 1], out = [];
    for (let q = 0.26; q < 0.75; q += 0.04) for (let p = 0.02; p < 0.98; p += 0.01) {
      const x = Math.round((1 - q) * ((1 - p) * a.x + p * b.x) + q * ((1 - p) * d.x + p * e.x)), y = Math.round((1 - q) * ((1 - p) * a.y + p * b.y) + q * ((1 - p) * d.y + p * e.y));
      if (x < 0 || y < 0 || x >= w || y >= h2) continue;
      const i = (y * w + x) * 4;
      out.push([data[i], data[i + 1], data[i + 2]]);
    }
    return out;
  }
  var share = (xs, is) => xs.filter(is).length / Math.max(1, xs.length);
  var yellow = ([r, g, b]) => (Math.min(r, g) - b) / Math.max(r, g, 40);
  var light = ([r, g, b]) => 0.3 * r + 0.59 * g + 0.11 * b;
  function findTables(px) {
    const f = flatten(px), { w, h: h2 } = f, level = runs(f, true, 1, 7);
    const up = rules(runs(f, false, 1, 6), h2, w, w / 100, h2 * 0.25).sort((a, b) => a.at - b.at);
    const found = up.slice(1).flatMap((R2, i) => {
      const L = up[i], d = R2.at - L.at, g = d > w * 0.08 && d < w * 0.6 ? rowsBetween(L, R2, level, h2) : null;
      return g ? [{ L, R: R2, g }] : [];
    });
    const some = [];
    for (let i = 0; i < w * h2; i += 97) some.push(yellow([px.data[i * 4], px.data[i * 4 + 1], px.data[i * 4 + 2]]));
    const paper = mid2(some);
    const tables = found.map(({ g }) => {
      const rows = g.at.slice(1).map((_, r) => middle(px, g, r));
      const lit = rows.map((c) => share(c, (p) => yellow(p) > paper + 0.2) > 0.1);
      const white = rows.map((c) => c.length ? c.map(light).sort((a, b) => a - b)[Math.floor(c.length * 0.8)] : 0);
      const marker = rows.map((c, r) => {
        const near2 = Math.max(...white.slice(Math.max(0, r - 2), r + 3));
        return share(c, (p) => light(p) < near2 * 0.42) > 0.22;
      });
      return { g, lit, marker };
    });
    const usual = found.length ? mid2(found.map((t) => t.R.at - t.L.at)) : 0;
    return { f, tables, gap: found.some((t, i) => i > 0 && t.L.at - found[i - 1].R.at > usual * 0.6) };
  }
  var WAYS2 = [[64, "plain", 0], [88, "plain", 0], [64, "strong", 0], [88, "plain", 0.2]];
  var DAY_WAYS = WAYS2.length;
  var trimmed = (c, part) => {
    const k = Math.round(c.h * part), v = c.v.slice();
    v.fill(1, 0, k * c.w);
    v.fill(1, (c.h - k) * c.w);
    return { ...c, v };
  };
  function* dayPages({ f, tables }) {
    const inked2 = tables.map(({ g }) => g.at.slice(1).map((_, r) => r).filter((r) => !empty(cellAt(f, g, r, 0, 64))));
    for (const [height, contrast, trim] of WAYS2) {
      for (const [table, { g }] of tables.entries()) {
        const rows = inked2[table];
        if (!rows.length) continue;
        const cells = rows.map((r) => {
          const c = cellAt(f, g, r, 0, height);
          return trim ? trimmed(c, trim) : c;
        });
        yield { table, rows, ...sheetOf(cells, contrast), boxAt: (y) => boxOf(y, height, rows.length) };
      }
    }
  }

  // src/core/dayread.ts
  var most3 = (xs) => {
    const n = /* @__PURE__ */ new Map();
    for (const x of xs) n.set(x, (n.get(x) ?? 0) + 1);
    return [...n].sort((a, b) => b[1] - a[1])[0]?.[0];
  };
  var same = (a, b) => a.toLowerCase() === b?.toLowerCase();
  var PRIVATE = /\bpriv|\bplays?\b/i;
  var YARD = /\byard\b/i;
  var TRIAL = /[\s(–-]*\beval\w*\)?/i;
  var HALF = /(?<=\S)\s+(?:\S?[\\/]\S{0,2}|½)(?:\s.*)?$/;
  var WORD = /^[A-Z][A-Za-z'’-]+$/;
  var bare = (t) => t.replace(/^[^A-Za-z]+|[^A-Za-z]+$/g, "");
  var cased = (t) => /^[A-Z]{3,}$/.test(t) ? t[0] + t.slice(1).toLowerCase() : t;
  var initial2 = (t) => t && (/^[A-Z]$/.test(t) || /^[A-Z][a-z]$/.test(t) && t[0].toLowerCase() === t[1]) ? t[0] : "";
  function readOne(text) {
    const raw = text.split(/\s+/), [a, b, c] = raw.map(bare).filter(Boolean).map(cased);
    if (!a || !WORD.test(a)) return null;
    if (/^[cpsuvwz]\.?$/.test(raw[raw.findIndex((t) => cased(bare(t)) === a) + 1] ?? "")) return { name: a, letter: b.toUpperCase() };
    if (initial2(b)) return { name: a, letter: initial2(b) };
    if (!b || !/^[A-Z][a-z]{2,}$/.test(b)) return { name: a, letter: "" };
    return initial2(c) ? { name: `${a} ${b}`, letter: initial2(c) } : { name: a, letter: b[0], two: `${a} ${b}` };
  }
  var linesOf2 = (text) => text.split(" / ");
  function readBox(text) {
    for (const line of linesOf2(text)) {
      const got = line.replace(HALF, "").replace(TRIAL, " ").split(/\s*&\s*|\s+and\s+/).map(readOne);
      if (!got.length || got.some((d) => !d)) continue;
      const dogs = got, letter = dogs.at(-1).letter;
      return dogs.map((d) => d.letter ? d : { ...d, letter });
    }
    return [];
  }
  var titleOf = (t) => t.split(" / ")[0].replace(/([/-])\s*[)\]}]\s*$/, "$1J").replace(/[\s;:|.,]+$/, "");
  function readTable(boxes) {
    const top = boxes.slice(0, 3).findIndex((b) => b.texts.some((t) => YARD.test(t) || PRIVATE.test(t)));
    if (top < 0) return null;
    const said = boxes[top].texts.filter((t) => YARD.test(t) || PRIVATE.test(t)).map(titleOf);
    const out = { title: most3(said), said, kind: said.some((t) => YARD.test(t)) ? "yard" : "private", rows: [], covered: [], cut: false };
    boxes.forEach((b, at) => {
      if (at <= top) return;
      const reads = b.texts.map(readBox).filter((r) => r.length), count2 = most3(reads.map((r) => r.length)) ?? 0;
      if (b.marker) out.covered.push(at);
      else if (count2 || b.lit) {
        const alike = reads.filter((r) => r.length === count2);
        const dogs = Array.from({ length: count2 }, (_, i) => {
          const all = alike.map((r) => r[i]), name = most3(all.map((o) => o.name)), letter = most3(all.filter((o) => o.name === name).map((o) => o.letter));
          const agree = (is) => all.filter(is).length > b.texts.length / 2;
          return { name, letter, sure: agree((o) => o.name === name) && agree((o) => o.letter === letter), reads: all, of: b.texts.length };
        });
        const half = b.texts.filter((t) => linesOf2(t).some((l) => HALF.test(l))).length >= b.texts.length / 2;
        out.rows.push({ dogs, lit: b.lit, at, ...b.texts.some((t) => TRIAL.test(t)) ? { trial: true } : {}, ...half ? { half: true } : {} });
      }
      if (at === boxes.length - 1) out.cut = b.marker || b.lit || count2 > 0;
    });
    return out;
  }
  var yardKey = (s5) => s5.toUpperCase().replace(/YARD/, "").replace(/[^A-Z0-9]/g, "");
  var yardsIn = (t, yards2) => t.kind === "private" ? [] : t.said.flatMap((s5) => {
    const parts = s5.toUpperCase().split(/YARD/)[1]?.match(/[A-Z0-9]+/g) ?? [], out = [];
    for (let n = parts.length; n > 0; n--) for (let i = 0; i + n <= parts.length; i++) out.push(...yards2.filter((y) => [y.id, y.name].some((k) => yardKey(k) === parts.slice(i, i + n).join(""))).map((y) => y.id));
    return out;
  });
  var yardFor = (t, yards2) => most3(yardsIn(t, yards2));
  function yardEither(t, yards2) {
    const fits = ["outdoor", "indoor"].flatMap((set) => yardFor(t, yards2.filter((y) => y.set === set)) ?? []);
    return fits.length === 1 ? fits[0] : void 0;
  }
  var near = (d, name) => d.name.length >= 4 ? nearlySame(d.name.toLowerCase(), name.toLowerCase()) : same(d.name, name);
  var mostly = (d, n) => n.reads.filter((o) => near(d, o.name)).length >= n.of / 2;
  var likely = (ds, yards2) => {
    const rank2 = (d) => (d.lastYard && yards2.has(d.lastYard) ? 0 : 2) + (d.usual === "daycare" ? 0 : 1), last = (d) => [...d.visits].sort().at(-1) ?? "";
    return [...ds].sort((a, b) => rank2(a) - rank2(b) || last(b).localeCompare(last(a))).map((d) => d.id);
  };
  var lastHere = (ds, yards2) => {
    const here = ds.filter((d) => d.lastYard && yards2.has(d.lastYard));
    return here.length === 1 ? { dog: here[0].id, choices: [here[0].id], before: true } : null;
  };
  function byLetter(n, known, w, yards2) {
    const hit = most3(n.reads.flatMap((o) => known.filter((d) => same(d.name, o.two) || same(d.name, o.name) && d.letter.toUpperCase() === o.letter).slice(0, 1)));
    if (hit) {
      const ds = known.filter((d) => same(d.name, hit.name) && d.letter === hit.letter);
      return ds.length === 1 ? { dog: ds[0].id, choices: [ds[0].id] } : lastHere(ds, yards2) ?? { choices: likely(ds, yards2) };
    }
    const close2 = matchDog(n.name, n.letter, known);
    if (close2.length === 1 && mostly(w.dogs.get(close2[0]), n)) return { dog: close2[0], choices: close2, heard: n.name };
    if (close2.length) return { choices: close2 };
    const others = known.filter((d) => same(d.name, n.name));
    return { choices: others.length ? likely(others, yards2) : archivedLike(w, n.name, n.letter) };
  }
  function byName(n, known, w, yards2, taken) {
    const named = known.filter((d) => same(d.name, n.name)), any = named.length ? named : known.filter((d) => n.reads.some((o) => same(d.name, o.name)));
    const alike = any.length ? any : known.filter((d) => n.reads.some((o) => near(d, o.name)));
    if (alike.length) {
      const left = alike.filter((d) => !taken.has(d.id)), day = left.filter((d) => d.usual === "daycare");
      const one = day.length === 1 && left.every((d) => d === day[0] || d.usual === "boarder") ? day[0] : left.length === 1 && left[0].usual !== "boarder" ? left[0] : void 0;
      if (one && (any.length || mostly(one, n))) return { dog: one.id, choices: [one.id], bare: true, ...any.length ? {} : { heard: n.name } };
      if (!left.length) return { choices: [], other: true };
      return (any.length ? lastHere(left, yards2) : null) ?? { choices: likely(left, yards2) };
    }
    return { choices: [...w.dogs.values()].filter((d) => d.archived && same(d.name, n.name)).map((d) => d.id) };
  }
  function settle2(it, w) {
    const v = it.dog ? w.visits.get(it.dog) : void 0;
    delete it.inNow;
    delete it.went;
    if (v?.homeAt) it.went = true;
    else if (v) it.inNow = v.stay;
    it.on = it.lit && !v && !it.also && !!it.dog;
  }
  function isWho(it, dog, w) {
    Object.assign(it, { dog, choices: [dog], sure: true });
    delete it.heard;
    delete it.bare;
    delete it.before;
    delete it.other;
    settle2(it, w);
  }
  function dayItems(tables, w, yards2) {
    const known = regulars(w), out = [], taken = /* @__PURE__ */ new Set(), none = /* @__PURE__ */ new Set(), names2 = /* @__PURE__ */ new Map(), yardsOf = tables.map((t) => new Set(yardsIn(t, yards2)));
    const priv = (i) => tables[i.table].kind === "private";
    tables.forEach((t, table) => {
      for (const r of t.rows) for (const n of r.dogs.length ? r.dogs : [null]) {
        const it = { table, at: r.at, lit: r.lit, ...r.trial ? { trial: true } : {}, name: n?.name ?? "", letter: n?.letter ?? "", sure: !!n?.sure, choices: [], on: false, half: !!r.half };
        out.push(it);
        if (!n) continue;
        names2.set(it, n);
        if (!n.letter) continue;
        Object.assign(it, byLetter(n, known, w, yardsOf[table]));
        if (it.dog && !priv(it)) taken.add(it.dog);
      }
    });
    for (const [it, n] of names2) if (!n.letter) Object.assign(it, byName(n, known, w, yardsOf[it.table], priv(it) ? none : taken));
    for (const it of out) if (it.trial) {
      delete it.dog;
      delete it.bare;
      delete it.before;
      delete it.heard;
    }
    const main2 = /* @__PURE__ */ new Map();
    for (const it of out) {
      const was = it.dog && main2.get(it.dog);
      if (!was) {
        if (it.dog) main2.set(it.dog, it);
        continue;
      }
      if (it.bare && was.bare && !priv(it) && !priv(was)) {
        delete it.dog;
        delete it.bare;
        delete it.heard;
        continue;
      }
      const [stay2, other] = priv(was) && !priv(it) ? [it, was] : [was, it];
      other.also = tables[stay2.table].title;
      stay2.half ||= other.half;
      if (!stay2.lit && other.lit) {
        stay2.lit = true;
        stay2.by = tables[other.table].title;
      }
      main2.set(it.dog, stay2);
    }
    for (const it of out) settle2(it, w);
    return out;
  }
  function daySummary(items, covered = 0) {
    const matched = items.filter((it) => it.dog).length;
    const toName = items.filter((it) => it.lit && !it.dog).length;
    const other = items.filter((it) => !it.dog && !it.lit).length;
    return { read: items.length, matched, toName, other, covered };
  }
  function fitsAt(t, at, name) {
    const known = t.rows.filter((r) => r.dogs[0]?.sure), is = name.toLowerCase(), of = (r) => r?.dogs[0].name.toLowerCase();
    const up = of(known.filter((r) => r.at < at).at(-1)), down = of(known.find((r) => r.at > at));
    return (!up || up <= is) && (!down || is <= down);
  }
  var unlisted = (items, w, gone) => [...w.visits.values()].filter((v) => v.stay === "daycare" && !!v.homeAt === gone && !items.some((i) => i.dog === v.dog));
  function coveredOpen(tables, items, w, yards2) {
    if (!unlisted(items, w, false).length) return [];
    const gone = unlisted(items, w, true);
    return tables.flatMap((t, table) => {
      const mine = new Set(yardsIn(t, yards2));
      return t.covered.filter((at) => {
        const i = gone.findIndex((v) => fitsAt(t, at, w.dogs.get(v.dog).name) && (!v.yard || !mine.size || mine.has(v.yard)));
        if (i >= 0) gone.splice(i, 1);
        return i < 0;
      }).map((at) => ({ table, at }));
    });
  }
  function whoLeft(tables, table, at, items, w, yards2) {
    const mine = new Set(yardsIn(tables[table], yards2));
    return unlisted(items, w, false).map((v) => {
      const fits = fitsAt(tables[table], at, w.dogs.get(v.dog).name), maybe = items.some((i) => !i.dog && i.choices.includes(v.dog));
      return { dog: v.dog, fits, rank: (fits ? 0 : 4) + (maybe ? 2 : 0) + (v.yard && mine.has(v.yard) ? 0 : 1) };
    }).sort((a, b) => a.rank - b.rank).map(({ dog, fits }) => ({ dog, fits }));
  }
  function dayBodies(items, tables, yards2, w, left = []) {
    const out = [], done3 = /* @__PURE__ */ new Set();
    for (const it of items) {
      const v = it.dog ? w.visits.get(it.dog) : void 0;
      if (!it.on || !it.dog || done3.has(it.dog) || v && !v.homeAt) continue;
      done3.add(it.dog);
      const group = tables[it.table].kind === "yard", yard = yards2[it.table];
      out.push({ kind: "in", dog: it.dog, stay: "daycare", group });
      if (group && yard) out.push({ kind: "yard", dog: it.dog, yard });
      if (it.half) out.push({ kind: "tag", dog: it.dog, tag: "half", on: true });
    }
    for (const dog of left) {
      const v = w.visits.get(dog);
      if (v && !v.homeAt) out.push({ kind: "home", dog });
    }
    return out;
  }

  // src/ui/camera.ts
  function drawToBlob(src, w, ht, maxW, long = Infinity, quality = 0.85) {
    const k = Math.min(1, maxW / w, long / Math.max(w, ht));
    const c = h("canvas");
    c.width = Math.round(w * k);
    c.height = Math.round(ht * k);
    c.getContext("2d").drawImage(src, 0, 0, c.width, c.height);
    return new Promise((r) => c.toBlob((b) => r(b), "image/jpeg", quality));
  }
  async function shrink(b, maxW, long = Infinity, quality) {
    const bmp = await createImageBitmap(b);
    return drawToBlob(bmp, bmp.width, bmp.height, maxW, long, quality);
  }
  function clampSquare(cx, cy, size, w, h2) {
    const s5 = Math.min(size, w, h2);
    const x = Math.min(Math.max(cx - s5 / 2, 0), w - s5);
    const y = Math.min(Math.max(cy - s5 / 2, 0), h2 - s5);
    return { x, y, size: s5 };
  }
  function cropToBlob(src, sx, sy, side, out = 512, quality = 0.9) {
    const c = h("canvas");
    c.width = out;
    c.height = out;
    c.getContext("2d").drawImage(src, sx, sy, side, side, 0, 0, out, out);
    return new Promise((r) => c.toBlob((b) => r(b), "image/jpeg", quality));
  }
  function cropFace(src) {
    return new Promise(async (resolve) => {
      let bmp;
      try {
        bmp = await createImageBitmap(src);
      } catch {
        resolve(src);
        return;
      }
      const W = bmp.width, H = bmp.height;
      let size = Math.min(W, H), cx = W / 2, cy = H / 2;
      let scale = 1, offX = 0, offY = 0, cw = 0, ch = 0;
      const canvas = h("canvas", { class: "crop-canvas" });
      const view = h("div", { class: "cam-view" }, canvas);
      const zoom = h("input", { type: "range", min: "0", max: "100", value: "0", class: "crop-zoom", "aria-label": "Zoom" });
      const ctx = canvas.getContext("2d");
      const layout = () => {
        cw = view.clientWidth || 320;
        ch = view.clientHeight || 320;
        canvas.width = cw;
        canvas.height = ch;
        scale = Math.min(cw / W, ch / H);
        offX = (cw - W * scale) / 2;
        offY = (ch - H * scale) / 2;
      };
      const draw = () => {
        const sq = clampSquare(cx, cy, size, W, H);
        cx = sq.x + sq.size / 2;
        cy = sq.y + sq.size / 2;
        size = sq.size;
        ctx.clearRect(0, 0, cw, ch);
        ctx.drawImage(bmp, offX, offY, W * scale, H * scale);
        ctx.fillStyle = "rgba(0,0,0,0.55)";
        ctx.fillRect(0, 0, cw, ch);
        const rx = offX + sq.x * scale, ry = offY + sq.y * scale, rs = sq.size * scale;
        ctx.drawImage(bmp, sq.x, sq.y, sq.size, sq.size, rx, ry, rs, rs);
        ctx.strokeStyle = "#fff";
        ctx.lineWidth = 2;
        ctx.strokeRect(rx + 1, ry + 1, rs - 2, rs - 2);
      };
      const relayout = () => {
        layout();
        draw();
      };
      zoom.addEventListener("input", () => {
        size = Math.min(W, H) * (1 - 0.7 * (Number(zoom.value) / 100));
        draw();
      });
      let drag = false, lx = 0, ly = 0;
      canvas.addEventListener("pointerdown", (e) => {
        drag = true;
        lx = e.clientX;
        ly = e.clientY;
        canvas.setPointerCapture(e.pointerId);
      });
      canvas.addEventListener("pointermove", (e) => {
        if (!drag) return;
        cx -= (e.clientX - lx) / scale;
        cy -= (e.clientY - ly) / scale;
        lx = e.clientX;
        ly = e.clientY;
        draw();
      });
      canvas.addEventListener("pointerup", () => {
        drag = false;
      });
      const finish = async (out) => {
        window.removeEventListener("resize", relayout);
        ov.remove();
        if (out === null) {
          resolve(null);
          return;
        }
        if (out === "whole") {
          resolve(src);
          return;
        }
        const sq = clampSquare(cx, cy, size, W, H);
        resolve(await cropToBlob(bmp, sq.x, sq.y, sq.size));
      };
      const ov = h(
        "div",
        { class: "camera crop" },
        h("div", { class: "cam-title" }, "Frame the face: drag, and slide to zoom"),
        view,
        h("div", { class: "crop-zoomrow" }, zoom),
        h("div", { class: "cam-alt" }, h("button", { onclick: () => finish("whole") }, "Use whole photo")),
        h(
          "div",
          { class: "cam-btns" },
          h("button", { "data-cancel": "", onclick: () => finish(null) }, "Cancel"),
          h("button", { class: "shutter", onclick: () => finish("crop") }, "Save")
        )
      );
      document.body.append(ov);
      window.addEventListener("resize", relayout);
      queueMicrotask(() => {
        layout();
        draw();
      });
    });
  }
  var GUIDE = { top: 0.3, height: 0.14 };
  function runCamera(title, { guide, sheet = false, multi = false }) {
    const [maxW, long, quality] = sheet ? [Infinity, sheet === true ? 2400 : sheet, sheet === true ? 0.85 : 0.97] : [1600, Infinity, 0.85];
    return new Promise((resolve) => {
      const shots = [];
      let stream = null;
      const video = h("video", { autoplay: true, playsinline: true });
      video.muted = true;
      const msg = h("div", { class: "cam-msg" }, "Starting camera...");
      const box = guide ? h("div", { class: "cam-guide hidden" }, h("span", {}, guide)) : null;
      const view = h("div", { class: "cam-view" }, video, box, msg);
      const place2 = () => {
        const vw = video.videoWidth, vh = video.videoHeight, ew = view.clientWidth, eh = view.clientHeight;
        if (!box || !vw || !ew) return;
        const s5 = Math.min(ew / vw, eh / vh), w = vw * s5, ph = vh * s5;
        Object.assign(box.style, { left: `${(ew - w) / 2}px`, width: `${w}px`, top: `${(eh - ph) / 2 + GUIDE.top * ph}px`, height: `${GUIDE.height * ph}px` });
        box.classList.remove("hidden");
      };
      video.addEventListener("loadedmetadata", place2);
      video.addEventListener("resize", place2);
      window.addEventListener("resize", place2);
      let closed = false, shot = null, url = "";
      let preview = null;
      const done3 = (list) => {
        closed = true;
        stream?.getTracks().forEach((t) => t.stop());
        if (url) URL.revokeObjectURL(url);
        window.removeEventListener("resize", place2);
        ov.remove();
        resolve(list);
      };
      const showDone = () => {
        if (doneBtn && doneRow) {
          doneBtn.textContent = `Done (${shots.length} sheet${shots.length === 1 ? "" : "s"})`;
          doneRow.classList.toggle("hidden", shots.length === 0);
        }
      };
      const showShot = (b) => {
        shot = b;
        url = URL.createObjectURL(b);
        preview = h("img", { class: "cam-shot", src: url, alt: "" });
        view.append(preview);
        altRow.classList.add("hidden");
        takeRow.classList.add("hidden");
        doneRow?.classList.add("hidden");
        confirmRow.classList.remove("hidden");
      };
      const toLive = () => {
        if (url) URL.revokeObjectURL(url);
        url = "";
        shot = null;
        preview?.remove();
        preview = null;
        confirmRow.classList.add("hidden");
        altRow.classList.remove("hidden");
        takeRow.classList.remove("hidden");
        showDone();
      };
      const useShot = () => {
        if (!shot) return;
        if (multi) {
          shots.push(shot);
          toLive();
        } else done3([shot]);
      };
      const shoot = async () => {
        if (stream && video.videoWidth) showShot(await drawToBlob(video, video.videoWidth, video.videoHeight, maxW, long, quality));
      };
      const other = async (cam) => {
        if (multi && !cam) {
          const picked = await pickFiles("image/*");
          for (const f2 of picked) shots.push(await shrink(f2, maxW, long, quality));
          showDone();
          if (picked.length) toast("Those photos are still in your camera roll. Delete them there if you need to.");
          return;
        }
        const f = await pickFile("image/*", cam);
        if (f) showShot(await shrink(f, maxW, long, quality));
      };
      const altRow = h(
        "div",
        { class: "cam-alt" },
        h("button", { onclick: () => other(true) }, "Phone camera"),
        h("button", { onclick: () => other(false) }, "From gallery")
      );
      const takeRow = h("div", { class: "cam-btns" }, h("button", { "data-cancel": "", onclick: () => done3([]) }, "Cancel"), h("button", { class: "shutter", onclick: shoot }, "Take"));
      const confirmRow = h("div", { class: "cam-btns hidden" }, h("button", { "data-cancel": "", onclick: toLive }, "Re-take"), h("button", { class: "shutter", onclick: useShot }, multi ? "Add sheet" : "Use it"));
      const doneBtn = multi ? h("button", { class: "shutter", onclick: () => done3(shots) }, "Done (0 sheets)") : null;
      const doneRow = doneBtn ? h("div", { class: "cam-btns cam-done hidden" }, doneBtn) : null;
      const ov = h("div", { class: "camera" }, h("div", { class: "cam-title" }, title), view, altRow, takeRow, ...doneRow ? [doneRow] : [], confirmRow);
      document.body.append(ov);
      if (!navigator.mediaDevices?.getUserMedia) {
        msg.textContent = "No camera here. Use Phone camera.";
        return;
      }
      navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" }, width: { ideal: sheet ? 3840 : 1920 }, height: { ideal: sheet ? 2160 : 1080 } }, audio: false }).then((s5) => {
        if (closed) {
          s5.getTracks().forEach((t) => t.stop());
          return;
        }
        stream = s5;
        video.srcObject = s5;
        msg.textContent = "";
        return video.play();
      }).catch((e) => {
        msg.textContent = `Camera didn't open (${e.name}). Use Phone camera.`;
      });
    });
  }
  function camera(title, guide, sheet = false) {
    return runCamera(title, { guide, sheet }).then((a) => a[0] ?? null);
  }
  function cameraSheets(title, sheet = false) {
    return runCamera(title, { sheet, multi: true });
  }

  // src/ui/ocr.ts
  var dir = () => new URL("ocr/", location.href).href;
  var ready = null;
  function script(src) {
    return new Promise((ok, fail) => {
      const s5 = document.createElement("script");
      s5.src = src;
      s5.onload = () => ok();
      s5.onerror = () => fail(new Error("reader did not load"));
      document.head.append(s5);
    });
  }
  function worker() {
    ready ??= (async () => {
      const w = window;
      if (!w.Tesseract) await script(dir() + "tesseract.min.js");
      const t = await new Promise((ok, fail) => {
        w.Tesseract.createWorker("eng", 1, {
          workerPath: dir() + "worker.min.js",
          corePath: dir() + "tesseract-core-simd-lstm.wasm.js",
          langPath: dir().replace(/\/$/, ""),
          gzip: true,
          cacheMethod: "none",
          workerBlobURL: true,
          errorHandler: fail
        }).then(ok, fail);
      });
      await t.setParameters({ debug_file: "/dev/null" });
      return t;
    })().catch((e) => {
      ready = null;
      throw e;
    });
    return ready;
  }
  var loadReader = () => worker().then(() => {
  });
  function restartReader() {
    const old = ready;
    ready = null;
    old?.then((w) => w.terminate()).catch(() => {
    });
  }
  async function strip(photo) {
    const b = await createImageBitmap(photo);
    const y = Math.round(b.height * GUIDE.top), ht = Math.round(b.height * GUIDE.height);
    const c = document.createElement("canvas");
    c.width = b.width;
    c.height = ht;
    c.getContext("2d").drawImage(b, 0, y, b.width, ht, 0, 0, b.width, ht);
    b.close();
    return c;
  }
  async function readCardPhoto(photo, dogs) {
    const w = await worker();
    const known = [...dogs];
    await w.setParameters({ tessedit_pageseg_mode: "6" });
    const first = readCard((await w.recognize(await strip(photo))).data.text, known);
    if (first.name) return first;
    await w.setParameters({ tessedit_pageseg_mode: "11" });
    return readCard((await w.recognize(photo)).data.text, known);
  }
  async function turned(photo, deg, long = 2400) {
    const b = await createImageBitmap(photo);
    const k = Math.min(1, long / Math.max(b.width, b.height));
    const w = Math.round(b.width * k), ht = Math.round(b.height * k);
    const side = deg === 90 || deg === 270;
    const c = document.createElement("canvas");
    c.width = side ? ht : w;
    c.height = side ? w : ht;
    const g = c.getContext("2d");
    g.imageSmoothingQuality = "high";
    g.translate(c.width / 2, c.height / 2);
    g.rotate(deg * Math.PI / 180);
    g.drawImage(b, -w / 2, -ht / 2, w, ht);
    b.close();
    return c;
  }
  async function readAs(photo, [deg, psm]) {
    const w = await worker();
    await w.setParameters({ tessedit_pageseg_mode: psm });
    return (await w.recognize(await turned(photo, deg))).data.text;
  }
  async function linesAs(photo, [deg, psm]) {
    const w = await worker();
    await w.setParameters({ tessedit_pageseg_mode: psm });
    const c = await turned(photo, deg);
    const { data } = await w.recognize(c, {}, { text: true, blocks: true });
    if (!data.blocks) return data.text.split(/\r?\n/).map((text) => ({ text, x: 0 }));
    return data.blocks.flatMap((b) => b.paragraphs.flatMap((p) => p.lines.map((l) => ({ text: l.text.trim(), x: l.bbox.x0 / c.width }))));
  }
  var TOTAL_TRIES = [[270, "6"], [0, "6"], [90, "6"], [0, "3"], [180, "6"]];
  async function readTotalsPhoto(photo, step, stopped) {
    for (const [i, t] of TOTAL_TRIES.entries()) {
      if (stopped?.()) return null;
      step?.(i + 1, TOTAL_TRIES.length);
      const got = readTotals(await readAs(photo, t));
      if (got) return got;
    }
    return null;
  }
  function cutOut(page, ps, over) {
    const xs = ps.map((p) => p.x), ys = ps.map((p) => p.y), more = (Math.max(...ys) - Math.min(...ys)) * over;
    const x = Math.max(0, Math.min(...xs)), y = Math.max(0, Math.min(...ys) - more);
    const c = document.createElement("canvas");
    c.width = Math.max(1, Math.round(Math.min(page.width, Math.max(...xs)) - x));
    c.height = Math.max(1, Math.round(Math.min(page.height, Math.max(...ys) + more) - y));
    c.getContext("2d").drawImage(page, -x, -y);
    const url = c.toDataURL("image/jpeg", 0.8);
    drop(c);
    return url;
  }
  var SHEET_NAMES = [[64, "plain"], [88, "plain"], [88, "strong"], [110, "strong"]];
  var SHEET_RUNS = [[64, "strong"], [88, "strong"], [88, "plain"]];
  var SHEET_READS = SHEET_NAMES.length + 2 * SHEET_RUNS.length;
  async function readRosterTable(photo, deg, known, sides, step, stopped) {
    const page = await turned(photo, deg);
    try {
      const flat2 = flatten(pixels(page)), found = findGrid(flat2, ROSTER_FORM);
      if (!found) return null;
      const grid = moreRows(flat2, found);
      const cell = (r, c, height = 64) => cellAt(flat2, grid, r, c, height);
      const name = (r, height = 64) => leftOf(cell(r, 0, height), 0.82);
      const boxes = grid.at.slice(1).map((_, r) => ({ names: [], runs: [], ink: inked(leftOf(cell(r, 0), 0.5)), here: ticked(cell(r, 0)), off: crossed(leftOf(cell(r, 0), 0.7)) }));
      const w = await worker();
      await w.setParameters({ tessedit_pageseg_mode: "6" });
      let n = 0;
      for (const [height, contrast] of SHEET_NAMES) {
        if (stopped?.()) return null;
        step?.(++n, SHEET_READS);
        (await readCells(w, boxes.map((_, r) => name(r, height)), contrast)).forEach((t, r) => boxes[r].names.push(t));
        if (n === 1 && !boxes.some((b) => /[A-Z][a-z]{2}/.test(b.names[0]))) return null;
      }
      for (const c of [1, 2]) for (const [height, contrast] of SHEET_RUNS) {
        if (stopped?.()) return null;
        step?.(++n, SHEET_READS);
        (await readCells(w, boxes.map((_, r) => cell(r, c, height)), contrast)).forEach((t, r) => boxes[r].runs.push(t));
      }
      const rows = readRosterBoxes(boxes, known, sides);
      if (!rows) return null;
      const pics = new Map(rows.map((row) => [row.at, cutOut(page, [grid.at[row.at], grid.at[row.at + 1]].flatMap((l) => l.slice(0, 2)), 0.1)]));
      return { rows, pics };
    } finally {
      drop(page);
    }
  }
  async function readRosterPhoto(photo, dogs, sides, step, stopped) {
    const known = [...dogs];
    for (const deg of [0, 270, 90]) {
      if (stopped?.()) break;
      const got = await readRosterTable(photo, deg, known, sides, step, stopped);
      if (got) return got;
    }
    const tries = [[270, "6"], [0, "6"], [90, "6"]];
    let best = [];
    for (const [i, t] of tries.entries()) {
      if (stopped?.()) break;
      step?.(i + 1, tries.length);
      const rows = readRoster(await linesAs(photo, t), known, sides);
      if (rows.length > best.length) best = rows;
      if (best.length >= 4 && best.some((r) => r.dogs.length)) break;
    }
    return { rows: best.map((r) => ({ ...r, here: false })), pics: /* @__PURE__ */ new Map(), loose: true };
  }
  async function wordsAs(photo, [deg, psm]) {
    const w = await worker();
    await w.setParameters({ tessedit_pageseg_mode: psm });
    const c = await turned(photo, deg);
    const { data } = await w.recognize(c, {}, { text: true, blocks: true });
    return (data.blocks ?? []).flatMap((b) => b.paragraphs.flatMap((p) => p.lines.map((l) => (l.words ?? []).map((x) => ({
      text: x.text,
      x: (x.bbox.x0 + x.bbox.x1) / 2 / c.width,
      y: (x.bbox.y0 + x.bbox.y1) / 2 / c.height
    })))));
  }
  async function readCells(w, cells, contrast) {
    return readStack(w, sheetOf(cells, contrast), cells.length, (y) => boxOf(y, cells[0].h, cells.length));
  }
  async function readStack(w, s5, boxes, boxAt) {
    const c = document.createElement("canvas");
    c.width = s5.w;
    c.height = s5.h;
    const g = c.getContext("2d"), img = g.createImageData(s5.w, s5.h);
    for (let p = 0; p < s5.v.length; p++) {
      img.data[p * 4] = img.data[p * 4 + 1] = img.data[p * 4 + 2] = s5.v[p];
      img.data[p * 4 + 3] = 255;
    }
    g.putImageData(img, 0, 0);
    const { data } = await w.recognize(c, {}, { text: true, blocks: true });
    drop(c);
    const out = Array.from({ length: boxes }, () => []);
    for (const b of data.blocks ?? []) for (const p of b.paragraphs) for (const l of p.lines) out[boxAt((l.bbox.y0 + l.bbox.y1) / 2)].push(l.text.trim());
    return out.map((t) => t.join(" / "));
  }
  var NAMES = [[64, "plain"], [88, "plain"]];
  var RUNS = [[64, "strong"], [88, "strong"], [110, "strong"], [88, "plain"]];
  var NOTES = [[64, "strong"], [80, "strong"], [100, "plain"]];
  var UNDER = [[400, [0.6, 0.35]], [600, [0.4, 0.5]], [600, [0.6, 0.35]]];
  var READS = NAMES.length + RUNS.length + NOTES.length + UNDER.length;
  async function readPpsTable(photo, deg, known, sides, step, stopped) {
    const page = await turned(photo, deg);
    const flat2 = flatten(pixels(page)), grid = findGrid(flat2, PPS_FORM);
    if (!grid) {
      drop(page);
      return null;
    }
    const cell = (r, c, height = 64) => cellAt(flat2, grid, r, c, height);
    const rows = grid.at.slice(1).map((_, r) => r).filter((r) => !empty(cell(r, 1)) && !struck(cell(r, 1)) && !(struck(cell(r, 2)) && struck(cell(r, 5))));
    const part = (r, from, to) => cutOut(page, [grid.at[r], grid.at[r + 1]].flatMap((l) => [l[from], l[to]]), 0.15);
    const pics = new Map(rows.map((r, i) => [i, { name: part(r, 0, 2), run: !empty(cell(r, 0)), note: part(r, 8, 9) }]));
    drop(page);
    if (!rows.length) return null;
    const w = await worker();
    await w.setParameters({ tessedit_pageseg_mode: "6" });
    let n = 0;
    const column = async (c, ways) => {
      const got = [];
      for (const [height, contrast] of ways) {
        if (stopped?.()) break;
        step?.(++n, READS);
        got.push(await readCells(w, rows.map((r) => cell(r, c, height)), contrast));
      }
      return rows.map((_, i) => got.map((t) => t[i]));
    };
    const boxes = rows.map((r) => ({ names: [], runs: [], notes: [], ink: !empty(cell(r, 8)), am: hasXAt(flat2, grid, r, 2), pm: hasXAt(flat2, grid, r, 5) }));
    (await column(1, NAMES)).forEach((t, i) => {
      boxes[i].names = t;
    });
    const first = readPpsBoxes(boxes, known, sides);
    if (!first.header && first.rows.length < 3) return null;
    (await column(0, RUNS)).forEach((t, i) => {
      boxes[i].runs = t;
    });
    (await column(8, NOTES)).forEach((t, i) => {
      boxes[i].notes = t;
    });
    const under = [];
    for (const [height, ink] of UNDER) {
      if (stopped?.()) break;
      step?.(++n, READS);
      under.push((await readStack(w, plainSheet(cellAt(flat2, belowTable(grid), 0, 0, height), ink), 1, () => 0))[0]);
    }
    const date = paperDate(under);
    return { ...readPpsBoxes(boxes, known, sides), pics, ...date ? { date } : {} };
  }
  async function readPpsPhoto(photo, dogs, sides, step, stopped) {
    const known = [...dogs];
    for (const deg of [0, 90, 270]) {
      if (stopped?.()) return { rows: [], unread: [], pics: /* @__PURE__ */ new Map() };
      const got = await readPpsTable(photo, deg, known, sides, step, stopped);
      if (got) return got;
    }
    return { rows: await readPpsWords(photo, known, step, stopped), unread: [], pics: /* @__PURE__ */ new Map(), loose: true };
  }
  async function readPpsWords(photo, known, step, stopped) {
    const upright = [[0, "4"], [0, "6"]];
    const turns = [[90, "4"], [270, "4"]];
    const lines = [];
    for (const [i, t] of upright.entries()) {
      if (stopped?.()) return [];
      step?.(i + 1, upright.length);
      lines.push(...await wordsAs(photo, t));
    }
    const first = readPpsList(lines, known);
    if (first.header) return first.rows;
    let best = first.rows;
    for (const [i, t] of turns.entries()) {
      if (stopped?.()) break;
      step?.(upright.length + i + 1, upright.length + turns.length);
      const got = readPpsList(await wordsAs(photo, t), known);
      if (got.header) return got.rows;
      if (got.rows.length > best.length) best = got.rows;
    }
    return best;
  }
  async function readBoardPhoto(photo, dogs, sides, step, stopped) {
    const known = [...dogs];
    for (const deg of [0, 270, 90, 180]) {
      if (stopped?.()) return null;
      const page = await turned(photo, deg), width = page.width, flat2 = flatten(pixels(page));
      drop(page);
      const grid = findBoard(flat2);
      if (!grid) continue;
      const big = await turned(photo, deg, 3840), k = big.width / width, ctx = big.getContext("2d");
      const cut2 = (x, y, w, ht) => ({ w, h: ht, data: ctx.getImageData(x, y, w, ht).data });
      try {
        const rows = grid.at.slice(1).map((_, r) => boardRow(grid, r, k, big.width, big.height, cut2));
        const boxes = rows.map(() => ({ when: [], pets: [], owner: [], suite: [], action: [] }));
        const w = await worker();
        let n = 0, other = false;
        try {
          for (const p of boardPages(grid, rows, k)) {
            if (stopped?.()) return null;
            if (p.col !== "action" && !isBoard(boxes)) {
              other = true;
              break;
            }
            step?.(++n, PAGES + 1);
            await w.setParameters({ tessedit_pageseg_mode: p.mode, tessedit_char_whitelist: p.only });
            (await readStack(w, p, rows.length, p.boxAt)).forEach((t, i) => boxes[i][p.col].push(t));
          }
        } finally {
          await w.setParameters({ tessedit_char_whitelist: "" });
        }
        const board = readBoard(boxes, known, sides);
        if (other || !board.rows.length && !board.cats) continue;
        step?.(PAGES + 1, PAGES + 1);
        await w.setParameters({ tessedit_pageseg_mode: "6" });
        const wide = grid.at[0][4].x - grid.at[0][1].x;
        const strip2 = async (row, from, to) => {
          const y0 = Math.max(0, (Math.min(...row.map((p) => p.y)) + from * wide) * k), y1 = Math.min(big.height, (Math.max(...row.map((p) => p.y)) + to * wide) * k);
          if (y1 - y0 < 20) return "";
          const c = document.createElement("canvas");
          c.width = big.width;
          c.height = Math.round(y1 - y0);
          c.getContext("2d").drawImage(big, 0, -y0);
          const { data } = await w.recognize(c);
          drop(c);
          return data.text;
        };
        const totals = grid.more ? null : readTotals(await strip2(grid.at.at(-1), 0, 0.16));
        const top = boxes.some((b) => b.pets.some((t) => /pet\W*s?\W*name/i.test(t))) || /\bpet|owner|suite/i.test(await strip2(grid.at[0], -0.2, 0));
        return { board, totals, whole: top && !!totals, more: !!grid.more };
      } finally {
        drop(big);
      }
    }
    return null;
  }
  async function readDayPhoto(photo, step, stopped) {
    for (const deg of [0, 270, 90, 180]) {
      if (stopped?.()) return null;
      const page = await turned(photo, deg), got = findTables(pixels(page));
      try {
        if (!got.tables.length) continue;
        const w = await worker(), texts = got.tables.map((t) => t.lit.map(() => []));
        await w.setParameters({ tessedit_pageseg_mode: "6" });
        const read = () => got.tables.map((t, k) => readTable(t.lit.map((lit, r) => ({ texts: texts[k][r].length ? texts[k][r] : [""], lit, marker: t.marker[r] }))));
        let n = 0, other = false;
        for (const p of dayPages(got)) {
          if (stopped?.()) return null;
          if (n === got.tables.length && !read().some(Boolean)) {
            other = true;
            break;
          }
          step?.(++n, got.tables.length * DAY_WAYS);
          (await readStack(w, p, p.rows.length, p.boxAt)).forEach((t, i) => texts[p.table][p.rows[i]].push(t));
        }
        const tables = read(), on = tables.flatMap((t, k) => t ? [k] : []);
        if (other || !on.length) continue;
        const pics = on.map((k) => new Map([...tables[k].rows.map((r) => r.at), ...tables[k].covered].map((at) => [at, cutOut(page, [...got.tables[k].g.at[at], ...got.tables[k].g.at[at + 1]], 0.15)])));
        return { tables: on.map((k) => tables[k]), gap: got.gap || on.length < got.tables.length, pics };
      } finally {
        drop(page);
      }
    }
    return null;
  }
  function copyOf(src, long, turn = 0) {
    const k = Math.min(1, long / Math.max(src.width, src.height));
    const w = Math.round(src.width * k), ht = Math.round(src.height * k);
    const c = document.createElement("canvas");
    c.width = turn ? ht : w;
    c.height = turn ? w : ht;
    const g = c.getContext("2d");
    if (turn) {
      g.translate(c.width / 2, c.height / 2);
      g.rotate(turn * Math.PI / 2);
      g.drawImage(src, -w / 2, -ht / 2, w, ht);
    } else g.drawImage(src, 0, 0, w, ht);
    return c;
  }
  async function drawn(photo, long) {
    const b = await createImageBitmap(photo);
    const c = copyOf(b, long);
    b.close();
    return c;
  }
  var pixels = (c) => ({ w: c.width, h: c.height, data: c.getContext("2d").getImageData(0, 0, c.width, c.height).data });
  var drop = (c) => {
    c.width = c.height = 0;
  };
  function inkOnly(mask, w, ht) {
    const c = document.createElement("canvas");
    c.width = w;
    c.height = ht;
    const g = c.getContext("2d");
    const img = g.createImageData(w, ht);
    for (let p = 0; p < mask.length; p++) {
      const v = mask[p] ? 0 : 255;
      img.data[p * 4] = img.data[p * 4 + 1] = img.data[p * 4 + 2] = v;
      img.data[p * 4 + 3] = 255;
    }
    g.putImageData(img, 0, 0);
    return c;
  }
  async function readName(w, big) {
    const px = pixels(big);
    const masks = ["diff", "hue"].map((rule) => inkMask(px, rule)).filter((m) => inkBox(m, px.w, px.h));
    if (masks.some(tooGreen)) return { masks: [] };
    let best = null;
    for (const mask of masks) {
      const ink = inkOnly(mask, px.w, px.h);
      const { data } = await w.recognize(ink, {}, { text: true });
      drop(ink);
      const got = readMiniCard(data.text);
      if (got && (!best || (data.confidence ?? 0) > best.sure)) best = { ...got, masks: [mask], sure: data.confidence ?? 0 };
    }
    return best ? { name: best.name, letter: best.letter, masks: best.masks } : { masks };
  }
  async function cropFace2(big, masks) {
    if (!masks.length) return void 0;
    const small = copyOf(big, 600);
    const px = pixels(small), k = small.width / big.width;
    drop(small);
    for (const mask of masks) {
      const nb = nameBox(mask, big.width, big.height);
      const pic = nb && findPicture(px, { x0: Math.floor(nb.x0 * k), y0: Math.floor(nb.y0 * k), y1: Math.ceil(nb.y1 * k) });
      if (!pic) continue;
      const c = document.createElement("canvas");
      c.width = c.height = 480;
      c.getContext("2d").drawImage(big, pic.x / k, pic.y / k, pic.size / k, pic.size / k, 0, 0, 480, 480);
      const face2 = await new Promise((r) => c.toBlob((b) => r(b ?? void 0), "image/jpeg", 0.85));
      drop(c);
      return face2;
    }
    return void 0;
  }
  async function readCardScan(photo) {
    const w = await worker();
    await w.setParameters({ tessedit_pageseg_mode: "6" });
    const big = await drawn(photo, 2e3).catch(() => null);
    if (!big) return {};
    const turns = big.height > big.width ? [0, 1, -1] : [0];
    let spare;
    for (const turn of turns) {
      const c = turn ? copyOf(big, 2e3, turn) : big;
      const got = await readName(w, c);
      const face2 = got.name || !spare ? await cropFace2(c, got.masks) : void 0;
      if (c !== big) drop(c);
      if (got.name && face2) {
        drop(big);
        return { name: got.name, letter: got.letter, face: face2 };
      }
      spare ??= face2;
    }
    drop(big);
    return { face: spare };
  }

  // src/core/care.ts
  var byWhen3 = (a, b) => Date.parse(when(a)) - Date.parse(when(b)) || inOrder(a, b);
  function careBoard(lines, day) {
    const voided = voidedIds(lines);
    const care = lines.filter((l) => l.kind === "care" && !voided.has(l.id) && dayOf(when(l)) === day).sort(byWhen3);
    const rows = /* @__PURE__ */ new Map();
    for (const l of care) {
      if (l.what === "add") {
        if (!rows.has(l.dog)) rows.set(l.dog, { dog: l.dog, done: false, addId: l.id });
      } else {
        const r = rows.get(l.dog);
        if (r && !r.done) {
          r.done = true;
          r.doneId = l.id;
        }
      }
    }
    return [...rows.values()];
  }

  // src/ui/roster.ts
  var dayShort = (s5) => `${weekday(s5.slice(0, 10)).slice(0, 3)} ${Number(s5.slice(5, 7))}/${Number(s5.slice(8, 10))}`;
  var t12 = (s5) => {
    const H = Number(s5.slice(11, 13));
    return `${H % 12 || 12}:${s5.slice(14, 16)} ${H < 12 ? "AM" : "PM"}`;
  };
  async function whichYard(app) {
    const got = await choose(
      "Roster for which yard?",
      yardsToday(app).map((y) => ({ label: y.name, value: y.id, sub: y.desc })),
      { extra: [{ label: "Type a yard", value: "#type" }] }
    );
    if (got !== "#type") return got;
    const f = await form("Which yard?", [{ key: "y", label: "Yard", hint: "A number or a letter" }]);
    return f?.y || null;
  }
  async function rosterPhoto(app, yard) {
    const y = yard ?? await whichYard(app);
    if (!y) return;
    const name = yardName(app.setup, y);
    const photo = await app.shoot({ for: "sheet", yard: y }, `${name} roster`);
    if (!photo) return;
    const blob = await app.store.getPhoto(photo, "full");
    const b = busy("Reading the roster...");
    let read = { rows: [], pics: /* @__PURE__ */ new Map() };
    let note2 = "";
    try {
      const got = await Promise.race([readRosterPhoto(blob, regulars(app.world), app.setup.sides.map((s5) => s5.name), (i, of) => b.say(`Reading the roster... (${i} of ${of})`), b.stopped), b.stop]);
      if (got === "stop") note2 = "Reading stopped. Save keeps the photo.";
      else read = got;
    } catch {
      note2 = "The reader isn't ready on this phone yet. Save keeps the photo.";
    }
    b.done();
    if (!note2 && !read.rows.length) note2 = "No names read. Get the whole table in, flat and close. Save keeps the photo.";
    const items = await check(app, y, name, read, note2);
    if (!items) {
      await app.store.dropPhotos([photo]);
      return;
    }
    const before = app.rosters.find((r) => r.yard === y)?.rows.filter((r) => app.world.dogs.has(r.dog) && !items.some((it) => it.dog === r.dog)) ?? [];
    let keep = false;
    if (before.length) {
      const got = await choose(`${before.length} more on ${name}'s roster already`, [
        { label: "Keep them too", value: "keep", sub: "This photo adds to the roster" },
        { label: "Take them off", value: "drop", sub: "This photo is the whole roster" }
      ], { head: h("p", { class: "hint" }, `Not in this photo: ${before.map((r) => nameOf(app, r.dog)).join(", ")}`) });
      keep = got !== "drop";
    }
    const news = items.filter((it) => !it.dog);
    const made2 = news.length ? await app.act(...news.map((it) => ({ kind: "dog", name: it.name, letter: it.letter }))) : [];
    news.forEach((it, i) => {
      it.dog = made2[i].id;
    });
    const row = (it) => ({ dog: it.dog, ...it.run ? { run: it.run } : {} });
    const rows = [...items.map(row), ...keep ? before : []], fresh = items.filter((it) => it.here && standing(app.world, y, it.dog) !== "in").map(row);
    const saved = await app.act({ kind: "roster", yard: y, photo, rows }, ...backBodies(app.world, rows.map((r) => r.dog)), ...rosterBodies(app.world, y, fresh));
    app.undo([...made2, ...saved], `${name} roster saved: ${rows.length} dog${rows.length === 1 ? "" : "s"}, ${fresh.length} newly here`);
  }
  function check(app, yardId, yard, read, note2) {
    const at = (dog) => dog ? standing(app.world, yardId, dog) : "out";
    const isHere = (dog, checked) => at(dog) === "in" || checked && at(dog) === "out";
    const items = read.rows.map((r) => {
      const old = !r.dogs.length && r.name ? archivedLike(app.world, r.name, r.letter) : [];
      const like = r.dogs.length ? r.dogs : old, dog = like.length === 1 ? like[0] : void 0;
      return { at: r.at, name: r.name, letter: r.letter, run: r.run, checked: r.here, here: isHere(dog, r.here), dog, choices: like, old: !!dog && !!old.length, off: !!r.off, on: !r.off && (!!dog || !like.length && !!r.name) };
    });
    return new Promise((resolve) => {
      const list = h("div", { class: "rlist" }), tally = h("p", { class: "hint tally" });
      const finish = (v) => {
        sheet.remove();
        resolve(v);
      };
      const open = (it) => !it.dog && !it.off && (!it.name || it.choices.length > 0);
      const pic = (it) => {
        const src = it.at === void 0 ? void 0 : read.pics.get(it.at);
        return src ? h("img", { class: "daypic", src, alt: "This row of the sheet" }) : null;
      };
      const who = async (it) => {
        const any = () => pickDog(app, "Who is it?", [], { head: pic(it) ?? void 0, ...it.name ? { prefill: () => ({ name: it.name, letter: it.letter }) } : {} });
        let id;
        if (it.choices.length > 1) {
          const got = await choose(`Which ${it.name} ${it.letter}?`, it.choices.map((d) => ({ label: nameOf(app, d), value: d, sub: oldText(app, d) })), { head: pic(it) ?? void 0, extra: [{ label: "Another dog", value: "#any" }] });
          id = got === "#any" ? await any() : got;
        } else id = await any();
        if (!id) return;
        if (items.some((o) => o !== it && o.dog === id)) {
          toast(`${nameOf(app, id)} is on this list already`);
          return;
        }
        Object.assign(it, { dog: id, on: true, old: false, off: false, here: isHere(id, it.checked) });
        fill();
      };
      const count2 = () => {
        const on = items.filter((it) => it.on), left = items.filter(open).length, off = items.filter((it) => it.off && !it.on).length;
        tally.textContent = `${items.length} on the sheet: ${on.filter((it) => it.here).length} here, ${on.filter((it) => !it.here).length} not yet${off ? `, ${off} crossed off` : ""}${left ? `, ${left} to name` : ""}.`;
        go2.textContent = `Save ${on.length} dog${on.length === 1 ? "" : "s"}${left ? `, leave out ${left}` : ""}`;
      };
      const fill = () => {
        list.replaceChildren(...items.map((it) => {
          const box = h("input", { type: "checkbox", "aria-label": "On the roster", disabled: open(it) || it.off && !it.dog && !it.name });
          box.checked = it.on;
          box.addEventListener("change", () => {
            it.on = box.checked;
            count2();
          });
          const here = h("button", { class: `tog${it.here ? " on" : ""}`, "aria-pressed": it.here ? "true" : "false", disabled: at(it.dog) === "in" || at(it.dog) === "home", onclick: () => {
            it.here = !it.here;
            fill();
          } }, it.here ? "Here" : "Not yet");
          const called = it.dog ? nameOf(app, it.dog) : it.name ? `${it.name} ${it.letter}` : "Couldn't read this one";
          const says = [
            it.off ? "Crossed off on the paper" : "",
            it.run,
            at(it.dog) === "in" ? "in this yard already" : at(it.dog) === "home" ? "gone home today" : at(it.dog) === "moved" ? `${it.checked ? "checked here, but " : ""}in ${yardName(app.setup, app.world.visits.get(it.dog).yard)} on this phone` : "",
            it.old ? `${oldText(app, it.dog)}. Check it is the same dog` : "",
            !it.dog && it.name && !it.choices.length ? "New dog" : "",
            it.choices.length > 1 && !it.dog ? "Two dogs have this name" : ""
          ].filter(Boolean).join(" \xB7 ");
          return h(
            "div",
            { class: `rrow sheetrow${it.here ? "" : " away"}` },
            box,
            h("span", { class: "pname" }, called, says ? h("small", {}, says) : null),
            here,
            !it.dog || it.old || it.off ? pic(it) : null,
            h("button", { class: "pfix", onclick: () => who(it) }, open(it) ? it.choices.length ? `Which ${it.name} ${it.letter}?` : "Who is it?" : "Change")
          );
        }));
        count2();
      };
      const go2 = h("button", { class: "primary wide", onclick: () => {
        const seen2 = /* @__PURE__ */ new Set();
        finish(items.filter((it) => {
          const k = it.dog ?? `${it.name} ${it.letter}`;
          return it.on && !open(it) && !seen2.has(k) && !!seen2.add(k);
        }));
      } });
      const sheet = h(
        "div",
        { class: "sheet pick roster" },
        h("div", { class: "top" }, h("button", { class: "back", "data-cancel": "", onclick: () => finish(null) }, "Cancel"), h("b", {}, `${yard} roster`)),
        h("p", { class: "hint" }, note2 || (read.loose ? "The table's lines could not be found, so check marks were not read and dogs may be missing. A flatter, closer photo reads better." : 'Checked on the paper is Here. A copy without checks takes no dog out. Compare the count with the sheet. Notes and "No ..." dogs are not read: keep the paper.')),
        items.length ? tally : null,
        list,
        go2
      );
      fill();
      document.body.append(sheet);
    });
  }
  async function viewPhoto(app, o) {
    const blob = await app.store.getPhoto(o.photo, "full");
    const own = [];
    const show = (b) => {
      const u = URL.createObjectURL(b);
      own.push(u);
      return u;
    };
    const img = h("img", { src: blob ? show(blob) : "", alt: o.title });
    const box = h("div", { class: "rphoto" }, blob ? img : h("p", { class: "hint" }, "This photo is no longer on this phone."));
    const big = h("button", { onclick: () => {
      box.classList.toggle("zoom");
      big.textContent = box.classList.contains("zoom") ? "Smaller" : "Bigger";
    } }, "Bigger");
    let turning = false;
    const turn = h("button", { onclick: async () => {
      if (turning || !img.naturalWidth) return;
      turning = true;
      const c = document.createElement("canvas");
      c.width = img.naturalHeight;
      c.height = img.naturalWidth;
      const g = c.getContext("2d");
      g.translate(c.width, 0);
      g.rotate(Math.PI / 2);
      g.drawImage(img, 0, 0);
      const b = await new Promise((ok) => c.toBlob(ok, "image/jpeg", 0.9));
      if (b) {
        img.addEventListener("load", () => {
          turning = false;
        }, { once: true });
        img.src = show(b);
      } else turning = false;
    } }, "Turn");
    const close2 = () => {
      own.forEach((u) => URL.revokeObjectURL(u));
      sheet.remove();
    };
    const sheet = h(
      "div",
      { class: "sheet pick viewer" },
      h("div", { class: "top" }, h("button", { class: "back", "data-cancel": "", onclick: close2 }, "Close"), h("b", {}, o.title)),
      blob ? h("div", { class: "btns" }, turn, big, o.again ? h("button", { onclick: () => {
        close2();
        o.again();
      } }, "New photo") : null) : null,
      box,
      h("p", { class: "hint" }, o.hint)
    );
    document.body.append(sheet);
  }
  function viewRoster(app, r) {
    const today2 = r.at.slice(0, 10) === app.world.day;
    const on = r.rows.length ? r.rows.map((x) => nameOf(app, x.dog) + (x.run ? ` (${x.run})` : "")).join(", ") : "No dogs saved from it.";
    return viewPhoto(app, {
      photo: r.photo,
      title: `${yardName(app.setup, r.yard)} roster, ${today2 ? "" : `${dayShort(r.at)} `}${t12(r.at)}`,
      hint: `On it: ${on}`,
      again: today2 ? () => rosterPhoto(app, r.yard) : void 0
    });
  }
  var keepText = (days) => days ? `${days} days` : "until you change it";
  async function pickPast(app) {
    const past = pastRosters(app.lines, app.world.day, app.rosterDays);
    const r = await choose("Past rosters", past.map((x) => ({
      label: `${dayShort(x.at)} \xB7 ${yardName(app.setup, x.yard)}`,
      sub: `${t12(x.at)} \xB7 ${x.rows.length} dog${x.rows.length === 1 ? "" : "s"}`,
      value: x
    })), { head: h("p", { class: "hint" }, `Roster photos are kept ${keepText(app.rosterDays)}. Change it on Data.`) });
    if (r) viewRoster(app, r);
  }
  async function keepRosters(app) {
    const ids = (await app.store.photoIds()).filter((id) => id.startsWith("sheet-"));
    let bytes = 0;
    for (const id of ids) bytes += (await app.store.getPhoto(id, "full"))?.size ?? 0;
    const drops = (days2) => cardsToDrop(ids, app.world.day, false, days2);
    const days = await choose("Keep roster photos", ROSTER_KEEP.map((d) => {
      const n = drops(d).length;
      return {
        label: d ? `${d} days` : "Keep all",
        sub: [d === app.rosterDays ? "now" : "", n ? `deletes ${n} older now` : ""].filter(Boolean).join(" \xB7 ") || void 0,
        value: d
      };
    }), { head: h("p", { class: "hint" }, `${ids.length} roster photo${ids.length === 1 ? "" : "s"} on this phone, about ${Math.max(1, Math.round(bytes / 1e6))} MB. They are not in the day file.`) });
    if (days === null) return;
    const gone = drops(days);
    if (gone.length) await app.store.dropPhotos(gone);
    app.rosterDays = days;
    await app.store.setKv("rosterDays", days);
    toast(`Roster photos kept ${keepText(days)}.${gone.length ? ` ${gone.length} older deleted.` : ""}`);
    app.render();
  }

  // src/core/batch.ts
  var LATE = /* @__PURE__ */ Symbol("late");
  var STOP2 = /* @__PURE__ */ Symbol("stop");
  async function readEach(items, read, opt) {
    const got = [];
    const stopped = opt.stop.then(() => STOP2);
    let broke = 0;
    for (const [i, item] of items.entries()) {
      opt.step(i);
      let timer;
      const late = new Promise((ok) => {
        timer = setTimeout(() => ok(LATE), opt.limitMs);
      });
      let r;
      try {
        r = await Promise.race([read(item), late, stopped]);
      } catch {
        r = LATE;
      } finally {
        clearTimeout(timer);
      }
      if (r === STOP2) return { got, end: "stopped" };
      if (r !== LATE) {
        got.push(r);
        broke = 0;
        continue;
      }
      got.push(null);
      opt.restart();
      if (++broke >= opt.breaks) return { got, end: "broke" };
    }
    return { got, end: "all" };
  }

  // src/core/cardscan.ts
  var isTicked = (r, off) => r.kind !== "unread" && r.kind !== "old" && !r.at.some((i) => off.has(i));
  var norm2 = (s5) => s5.trim().replace(/\s+/g, " ").toLowerCase();
  var scanKey = (name, letter) => `${norm2(name)}|${letter.toUpperCase()}`;
  function planScan(reads, dogs, answers = /* @__PURE__ */ new Map()) {
    const rows = [];
    const byKey = /* @__PURE__ */ new Map();
    reads.forEach((r, i) => {
      const name = r.name?.trim().replace(/\s+/g, " ");
      const letter = r.letter?.trim().slice(0, 1).toUpperCase();
      if (!name || !letter) {
        rows.push({ kind: "unread", at: i });
        return;
      }
      const key = scanKey(name, letter);
      let row = byKey.get(key);
      if (!row) {
        const like = [...dogs.values()].filter((d) => norm2(d.name) === norm2(name) && d.letter.toUpperCase() === letter);
        const same2 = like.filter((d) => !d.archived), said = answers.get(key);
        if (same2.length) row = { kind: "known", dogs: same2.map((d) => d.id), at: [], face: null };
        else if (!like.length) row = { kind: "new", name, letter, at: [], face: null };
        else if (!said) row = { kind: "old", name, letter, dogs: like.map((d) => d.id), at: [], face: null };
        else if ("dog" in said) row = { kind: "known", dogs: [said.dog], at: [], face: null, back: true };
        else row = { kind: "new", name, letter, tell: said.tell, at: [], face: null };
        byKey.set(key, row);
        rows.push(row);
      }
      row.at.push(i);
      if (row.kind === "old") return;
      const takes = row.kind === "new" || row.dogs.length === 1 && !dogs.get(row.dogs[0])?.face;
      if (takes && row.face === null && r.face) row.face = i;
    });
    return rows;
  }

  // src/ui/nav.ts
  var OVERLAY = ".sheet.pick, .sheet.form, .camera, .busy";
  var navState = () => {
    const s5 = history.state;
    return s5 && typeof s5.rb === "number" ? s5 : { rb: 0 };
  };
  var shown = navState();
  var shownBefore = () => shown;
  var noteShown = () => {
    shown = navState();
  };
  function pushLayer(layer) {
    const s5 = navState();
    const rb = s5.rb + 1;
    history.pushState({ ...s5, rb, [layer]: rb }, "");
    shown = navState();
  }
  function popLayer(layer) {
    const s5 = navState();
    const at = s5[layer];
    if (!at) return false;
    history.go(-(s5.rb - at + 1));
    return true;
  }
  function unwind() {
    const s5 = navState();
    if (s5.rb > 0) history.go(-s5.rb);
  }

  // src/ui/cards.ts
  var PHOTO_LIMIT = 6e4;
  async function scanCards(app) {
    const files = await pickFiles("image/*");
    if (!files.length) return;
    pushLayer("cards");
    const lock = await navigator.wakeLock?.request("screen").catch(() => null);
    const b = busy("Getting the reader ready...");
    const all = files.length;
    let cards = [];
    let note2 = "";
    const up = await Promise.race([loadReader().then(() => "ready", () => "down"), b.stop]);
    if (up === "down") {
      cards = files.map((file) => ({ file }));
      note2 = "The reader isn't ready on this phone yet. Type the names, or try again with signal.";
    } else {
      const r = await readEach(up === "stop" ? [] : files, readCardScan, {
        limitMs: PHOTO_LIMIT,
        breaks: 3,
        stop: b.stop,
        restart: restartReader,
        step: (i) => b.say(`Reading ${i + 1} of ${all}...`)
      });
      cards = r.got.map((got, i) => ({ file: files[i], ...got }));
      const rest = cards.length < all;
      if (r.end === "broke") note2 = `The reader stopped after ${cards.length} of ${all}. ${rest ? "Only those are listed: scan the rest again." : "Type the names, or scan those again."}`;
      else if (rest) note2 = `Stopped after ${cards.length} of ${all}. Only those are listed.`;
    }
    b.done();
    void lock?.release().catch(() => {
    });
    await check2(app, cards, note2);
    popLayer("cards");
  }
  var plural = (n, one) => `${n} ${one}${n === 1 ? "" : "s"}`;
  function check2(app, cards, note2) {
    return new Promise((resolve) => {
      const urls2 = [];
      const url = (b) => {
        const u = URL.createObjectURL(b);
        urls2.push(u);
        return u;
      };
      const seen2 = /* @__PURE__ */ new Map();
      const srcOf = (b) => {
        if (!b) return null;
        if (!seen2.has(b)) seen2.set(b, url(b));
        return seen2.get(b);
      };
      const off = /* @__PURE__ */ new Set();
      const ticked2 = (r) => isTicked(r, off);
      const said = /* @__PURE__ */ new Map();
      const plan = () => planScan(cards.map((c) => ({ name: c.name, letter: c.letter, face: !!c.face })), app.world.dogs, said);
      const askOld = async (r) => {
        const a = await choose(`Is it this ${r.name} ${r.letter}?`, [
          ...r.dogs.map((id) => ({ label: `Yes, ${nameOf(app, id)}`, value: id, sub: oldText(app, id), pic: faceEl(app, app.world.dogs.get(id), "mid") })),
          { label: "No, another dog", value: "#new" }
        ], { head: h("p", { class: "hint" }, "Runboard only has an old office card for it. Check the picture.") });
        if (!a) return;
        if (a !== "#new") said.set(scanKey(r.name, r.letter), { dog: a });
        else {
          const f = await form(`Another ${r.name} ${r.letter}`, [{ key: "tell", label: "How to tell them apart (needed)", hint: 'Like "brown" or "small"' }], "OK");
          if (!f?.tell) return;
          said.set(scanKey(r.name, r.letter), { tell: f.tell });
        }
        fill();
      };
      const fix = async (at, title) => {
        const c = cards[at[0]];
        const f = await form(title, [
          { key: "name", label: "Dog name", value: c.name ?? "" },
          { key: "letter", label: "First letter of the family name", max: 1, upper: true, hint: "Only the letter. Never the whole name.", value: c.letter ?? "" }
        ], "Save", "No client names, no medicine.");
        const name = f?.name.replace(/\s+/g, " ");
        const letter = f?.letter.slice(0, 1).toUpperCase();
        if (!name || !letter) return;
        for (const i of at) {
          cards[i].name = name[0].toUpperCase() + name.slice(1);
          cards[i].letter = letter;
        }
        fill();
      };
      const pic = (src, fallback) => src ? h("span", { class: "face" }, h("img", { src, alt: "" })) : h("span", { class: "face blank" }, fallback);
      const rowEl2 = (r) => {
        if (r.kind === "unread") {
          const c = cards[r.at];
          return h(
            "div",
            { class: "crow un" },
            h("img", { class: "cardpic", loading: "lazy", decoding: "async", src: srcOf(c.file), alt: "Card photo" }),
            h("small", {}, "Couldn't read this one."),
            h("button", { onclick: () => fix([r.at], "Type the name") }, "Type name")
          );
        }
        if (r.kind === "old") {
          return h(
            "div",
            { class: "crow" },
            h("span", {}),
            pic(srcOf(cards[r.at[0]].face), r.name.slice(0, 1) + r.letter),
            h("button", { class: "cname", onclick: () => fix(r.at, "Fix the name") }, `${r.name} ${r.letter}`),
            h("button", { class: "pfix", onclick: () => askOld(r) }, "Is it this dog?")
          );
        }
        const box = h("input", { type: "checkbox" });
        box.checked = ticked2(r);
        box.addEventListener("change", () => {
          for (const i of r.at) {
            if (box.checked) off.delete(i);
            else off.add(i);
          }
          count2();
        });
        const many = r.at.length > 1 ? `${r.at.length} photos` : "";
        if (r.kind === "new") {
          return h(
            "div",
            { class: "crow" },
            box,
            pic(r.face === null ? null : srcOf(cards[r.face].face), r.name.slice(0, 1) + r.letter),
            h("button", { class: "cname", onclick: () => fix(r.at, "Fix the name") }, `${r.name} ${r.letter}${r.tell ? ` (${r.tell})` : ""}`),
            h("small", {}, [r.face === null ? "No picture found" : "Tap the name to fix it", many].filter(Boolean).join(" \xB7 "))
          );
        }
        const d = app.world.dogs.get(r.dogs[0]);
        const sub2 = r.back ? `Back from the archive${r.face === null ? "" : ", with this card's picture"}` : r.dogs.length > 1 ? `${r.dogs.length} dogs have this name: no face added` : r.face === null ? d.face ? "Has a face" : "No picture found" : "Add this card's picture as its face";
        return h(
          "div",
          { class: "crow" },
          r.face === null && !r.back ? h("span", {}) : box,
          r.face === null ? faceEl(app, d) : pic(srcOf(cards[r.face].face), ""),
          h("span", { class: "cname" }, `${d.name} ${d.letter}`),
          h("small", {}, [sub2, many].filter(Boolean).join(" \xB7 "))
        );
      };
      const list = h("div", { class: "clist" });
      const addBtn = h("button", { class: "primary wide" }, "Close");
      const counts = (rows) => {
        const dogs = rows.filter((r) => (r.kind === "new" || r.kind === "known" && r.back) && ticked2(r)).length;
        const faces = rows.filter((r) => r.kind !== "unread" && ticked2(r) && r.face !== null).length;
        return { dogs, faces };
      };
      const count2 = () => {
        const { dogs, faces } = counts(plan());
        addBtn.textContent = dogs ? `Add ${plural(dogs, "dog")}${faces ? ` and ${plural(faces, "face")}` : ""}` : faces ? `Add ${plural(faces, "face")}` : "Close";
      };
      const fill = () => {
        const rows = plan();
        const groups = [
          ["New dogs", rows.filter((r) => r.kind === "new")],
          ["In the archive", rows.filter((r) => r.kind === "old")],
          ["Already on the phone", rows.filter((r) => r.kind === "known")],
          ["Couldn't read", rows.filter((r) => r.kind === "unread")]
        ];
        list.replaceChildren(...groups.filter(([, rs]) => rs.length).map(([t, rs]) => h("section", {}, h("h4", {}, `${t} (${rs.length})`), rs.map(rowEl2))));
        if (!rows.length) list.replaceChildren(h("p", { class: "empty" }, "No photos read."));
        count2();
      };
      let adding = false;
      const finish = () => {
        sheet.remove();
        urls2.forEach((u) => URL.revokeObjectURL(u));
        resolve();
      };
      const leave2 = async () => {
        if (adding) return;
        const { dogs, faces } = counts(plan());
        if (dogs || faces) {
          const what = dogs ? plural(dogs, "dog") : plural(faces, "face");
          const go2 = await choose(`Leave without adding ${what}?`, [{ label: "Stay", value: false }, { label: "Leave", value: true, warn: true }]);
          if (!go2) return;
        }
        finish();
      };
      const storeFaces = async (rows) => {
        const ids = /* @__PURE__ */ new Map();
        if (!rows.length) return ids;
        const b = busy(`Saving 1 of ${rows.length}...`);
        const back = async () => {
          if (ids.size) await app.store.dropPhotos([...ids.values()]);
        };
        const batch = Date.now().toString(36);
        try {
          for (const [k, r] of rows.entries()) {
            if (b.stopped()) break;
            b.say(`Saving ${k + 1} of ${rows.length}...`);
            const blob = cards[r.face].face;
            const thumb = await shrink(blob, 240);
            ids.set(r, `face-card-${batch}-${k}`);
            await app.store.putPhoto(ids.get(r), blob, thumb);
          }
          if (!b.stopped()) return ids;
          await back();
          return null;
        } catch (e) {
          await back().catch(() => {
          });
          throw e;
        } finally {
          b.done();
        }
      };
      const save = async () => {
        const rows = plan().filter((r) => ticked2(r));
        const photos = await storeFaces(rows.filter((r) => r.face !== null));
        if (!photos) {
          toast("Stopped. Nothing added.");
          return;
        }
        adding = true;
        const news = rows.filter((r) => r.kind === "new");
        const dogLines = news.length ? await app.act(...news.map((r) => ({ kind: "dog", name: r.name, letter: r.letter, usual: "daycare", ...r.tell ? { tell: r.tell } : {} }))) : [];
        const back = rows.flatMap((r) => r.kind === "known" && r.back ? r.dogs : []);
        const bodies = [
          ...backBodies(app.world, back),
          ...[...photos].map(([r, photo]) => ({ kind: "face", dog: r.kind === "new" ? dogLines[news.indexOf(r)].id : r.dogs[0], photo, from: "card" })),
          // These are daycare dogs' cards, so a known dog with one comes for daycare too.
          ...rows.filter((r) => r.kind === "known" && photos.has(r) && app.world.dogs.get(r.dogs[0])?.usual !== "daycare").map((r) => ({ kind: "dog-edit", dog: r.dogs[0], usual: "daycare" }))
        ];
        const faceLines = bodies.length ? await app.act(...bodies) : [];
        finish();
        if (dogLines.length || faceLines.length) {
          const n = news.length + back.length;
          const what = [n ? plural(n, "dog") : "", photos.size ? plural(photos.size, "face") : ""].filter(Boolean).join(" and ");
          app.undo([...dogLines, ...faceLines], `Added ${what}`, [...photos.values()]);
        }
      };
      addBtn.addEventListener("click", () => {
        addBtn.disabled = true;
        save().catch((e) => {
          console.error("card save", e);
          toast("Not saved. Try again.", { red: true });
        }).finally(() => {
          adding = addBtn.disabled = false;
        });
      });
      const sheet = h(
        "div",
        { class: "sheet pick cards" },
        h("div", { class: "top" }, h("button", { class: "back", "data-cancel": "", onclick: () => void leave2() }, "Cancel"), h("b", {}, "Dog cards")),
        note2 ? h("p", { class: "hint warn" }, note2) : null,
        h("p", { class: "hint" }, "Untick any that are wrong. Tap a name to fix it. Kept: the dog's name, the family letter and its picture."),
        list,
        addBtn
      );
      fill();
      document.body.append(sheet);
    });
  }

  // src/ui/data.ts
  var blobToDataUrl = (b) => new Promise((ok) => {
    const r = new FileReader();
    r.onload = () => ok(String(r.result));
    r.readAsDataURL(b);
  });
  async function saveDay(app, quiet = false) {
    download(`runboard-day-${app.world.day}.jsonl`, toDayFile(app.log), "application/octet-stream");
    app.savedAt = stamp();
    await app.store.setKv("savedAt", app.savedAt);
    if (!quiet) toast("Day file saved to Downloads");
    app.render();
  }
  async function saveFaces(app) {
    const faces = {};
    for (const d of app.world.dogs.values()) {
      if (!d.face) continue;
      const b = await app.store.getPhoto(d.face, "full");
      if (b) faces[d.face] = await blobToDataUrl(b);
    }
    download(`runboard-faces-${app.world.day}.json`, JSON.stringify({ runboard: "faces", v: 1, faces }), "application/octet-stream");
    toast(`${Object.keys(faces).length} face photos saved to Downloads`);
  }
  function newYardId(yards2) {
    const taken = new Set(yards2.map((y) => y.id));
    let id;
    do {
      id = "y" + Math.random().toString(36).slice(2, 7);
    } while (taken.has(id));
    return id;
  }
  function patchYard(yards2, id, patch) {
    return yards2.map((y) => {
      if (y.id !== id) return y;
      const next = { ...y };
      for (const [k, v] of Object.entries(patch)) {
        if (v === void 0) delete next[k];
        else next[k] = v;
      }
      return next;
    });
  }
  async function saveYards(app, yards2, okMsg) {
    const why = await app.saveSetup({ ...app.setup, yards: yards2 });
    toast(why ?? okMsg, why ? { red: true } : {});
  }
  var yardLine = (y) => `${y.name} \u2014 ${y.set === "indoor" ? "Indoor" : "Outdoor"}${y.size ? `, ${y.size}` : ""}`;
  async function pickSize() {
    return choose("Size?", [
      { label: "No size", value: "none" },
      { label: "Small", value: "small" },
      { label: "Big", value: "big" }
    ]);
  }
  async function addYard(app) {
    const f = await form("Add a yard", [{ key: "name", label: "Name", max: 30 }]);
    const name = f?.name?.trim();
    if (!name) return;
    const set = await choose("Outdoor or indoor?", [
      { label: "Outdoor", value: "outdoor" },
      { label: "Indoor", value: "indoor" }
    ]);
    if (!set) return;
    const size = await pickSize();
    if (!size) return;
    const yard = { id: newYardId(app.setup.yards), name, set, ...size !== "none" ? { size } : {} };
    await saveYards(app, [...app.setup.yards, yard], `Added ${name}`);
  }
  async function editYard(app, y) {
    const canDelete = yardDeletable(app.lines, app.setup, y.id);
    const act = await choose(y.name, [
      { label: "Rename", value: "name" },
      { label: `Now ${y.set === "indoor" ? "indoor" : "outdoor"} \u2014 switch`, value: "set" },
      { label: `Size: ${y.size ?? "none"} \u2014 change`, value: "size" },
      { label: y.desc ? "Edit the note" : "Add a note", value: "desc" },
      y.retired ? { label: "Put back in use", value: "restore" } : { label: "Retire (hide from new work)", value: "retire" },
      ...canDelete ? [{ label: "Delete for good", value: "delete", grey: true }] : [{ label: "Delete \u2014 has history, so retire instead", value: "blocked", grey: true }]
    ]);
    if (!act) return;
    const ys = app.setup.yards;
    if (act === "name") {
      const f = await form("Rename yard", [{ key: "name", label: "Name", value: y.name, max: 30 }]);
      const name = f?.name?.trim();
      if (name) await saveYards(app, patchYard(ys, y.id, { name }), `Renamed to ${name}`);
    } else if (act === "set") {
      const set = y.set === "indoor" ? "outdoor" : "indoor";
      await saveYards(app, patchYard(ys, y.id, { set }), `${y.name} is now ${set}`);
    } else if (act === "size") {
      const size = await pickSize();
      if (size) await saveYards(app, patchYard(ys, y.id, { size: size === "none" ? void 0 : size }), "Size changed");
    } else if (act === "desc") {
      const f = await form("Yard note", [{ key: "desc", label: "Note", value: y.desc ?? "", max: 60 }]);
      if (f) await saveYards(app, patchYard(ys, y.id, { desc: f.desc.trim() || void 0 }), "Note saved");
    } else if (act === "retire") {
      await saveYards(app, patchYard(ys, y.id, { retired: true }), `${y.name} retired`);
    } else if (act === "restore") {
      await saveYards(app, patchYard(ys, y.id, { retired: void 0 }), `${y.name} back in use`);
    } else if (act === "delete") {
      const sure = await choose(`Delete ${y.name} for good? It was never used.`, [
        { label: "Delete for good", value: true, grey: true },
        { label: "Keep it", value: false }
      ]);
      if (sure) await saveYards(app, ys.filter((x) => x.id !== y.id), `${y.name} deleted`);
    } else if (act === "blocked") {
      toast(`${y.name} has history or is on a map \u2014 retire it instead of deleting.`);
    }
  }
  function yardsSection(app) {
    const retired = app.setup.yards.filter((y) => y.retired);
    return h(
      "section",
      { class: "t" },
      h("h3", {}, "Yards"),
      app.setup.yards.length ? "" : h("p", { class: "hint" }, "No yards yet. Add the ones you use for PPS and group play."),
      activeYards(app.setup.yards).map((y) => h("button", { class: "wide", onclick: () => editYard(app, y) }, yardLine(y))),
      h("button", { class: "wide primary", onclick: () => addYard(app) }, "Add a yard"),
      retired.length ? h(
        "details",
        { class: "retired" },
        h("summary", {}, `Retired (${retired.length})`),
        retired.map((y) => h("button", { class: "wide", onclick: () => editYard(app, y) }, yardLine(y)))
      ) : ""
    );
  }
  function viewData(app) {
    const savedAt = app.savedAt;
    const reg = regulars(app.world).length, old = app.world.dogs.size - reg;
    const pick = (accept, fn) => async () => {
      const f = await pickFile(accept);
      if (f) toast(await fn(await f.text()));
    };
    return h(
      "div",
      { class: "data" },
      h(
        "section",
        { class: "t" },
        h("h3", {}, "Dog cards"),
        h("p", { class: "hint" }, "Photos of the printed dog cards, as many as you like. Read on this phone: only the name, the family letter and the picture are kept."),
        h("button", { class: "wide", onclick: () => scanCards(app) }, "Add dogs from card photos")
      ),
      h(
        "section",
        { class: "t" },
        h("h3", {}, "Copies off the phone"),
        h("p", { class: "hint" }, savedAt ? `Day file last saved ${savedAt.slice(5, 10).replace("-", "/")} at ${clock(savedAt)}.` : "No day file saved yet."),
        h(
          "div",
          { class: "btns" },
          h("button", { class: "primary", onclick: () => saveDay(app) }, "Save day file"),
          h("button", { onclick: () => saveFaces(app) }, "Save faces file")
        ),
        h("p", { class: "hint" }, "They go to Downloads. At home, the PC script copies them off.")
      ),
      h(
        "section",
        { class: "t" },
        h("h3", {}, "Restore"),
        h("p", { class: "hint" }, "A day file or a faces file. Nothing already here is lost or doubled."),
        h("button", { class: "wide", onclick: pick(".jsonl,.json,.txt", (t) => app.restore(t)) }, "Restore from a file")
      ),
      h(
        "section",
        { class: "t" },
        h("h3", {}, "Yard roster photos"),
        h("p", { class: "hint" }, `Kept ${keepText(app.rosterDays)}. Dogs added from them stay either way.`),
        h("button", { class: "wide", onclick: () => keepRosters(app) }, "Change how long")
      ),
      yardsSection(app),
      h(
        "section",
        { class: "t" },
        h("h3", {}, "Setup file"),
        h("p", { class: "hint" }, app.setup.yards.length ? `Loaded: ${app.setup.sides.length} sides, ${app.setup.yards.length} yards, ${app.setup.schedule ? "times set" : "no times"}${app.setup.map?.length ? ", run map" : ""}.` : "Not loaded. It holds the sides, yards, times and run map. It stays on this phone and never goes online."),
        h("button", { class: "wide", onclick: pick(".json", (t) => app.loadSetup(t)) }, app.setup.yards.length ? "Load a newer setup file" : "Load setup file")
      ),
      h(
        "section",
        { class: "t" },
        h("h3", {}, "This phone"),
        h(
          "p",
          { class: "hint" },
          `${app.log.length} lines, ${reg} dogs${old ? ` and ${old} archived. Search finds an archived dog by name; checking it in makes it a regular one` : ""}. `,
          app.persisted ? "Chrome keeps this data." : app.persisted === false ? "Chrome may clear this data when space is low. Install the app and save day files." : ""
        ),
        app.persisted === false ? h("button", { onclick: async () => {
          app.persisted = await navigator.storage?.persist?.() ?? false;
          app.render();
        } }, "Ask Chrome to keep it") : "",
        h("p", { class: "hint" }, `Version ${app.version}. Nothing is sent anywhere.`),
        h("p", { class: "brandline" }, h("span", { class: "brand bwm" }, "Runboard"), " ", h("small", {}, "floor companion")),
        h("p", { class: "compat" }, "Works with KennelLink")
      )
    );
  }

  // src/ui/me.ts
  var t122 = (s5) => {
    const H = Number(s5.slice(11, 13));
    return `${H % 12 || 12}:${s5.slice(14, 16)} ${H < 12 ? "AM" : "PM"}`;
  };
  var range = (a, b) => {
    const x = t122(a), y = t122(b);
    return x.slice(-2) === y.slice(-2) ? `${x.slice(0, -3)} to ${y}` : `${x} to ${y}`;
  };
  var md = (day) => `${weekday(day)} ${Number(day.slice(5, 7))}/${Number(day.slice(8, 10))}`;
  var mins2 = (a, b) => Math.max(0, Math.round(((typeof b === "string" ? Date.parse(b) : b.getTime()) - Date.parse(a)) / 6e4));
  var FEELS = [{ key: "quiet", label: "Quiet" }, { key: "normal", label: "Normal" }, { key: "busy", label: "Busy" }];
  var feelOf = (f) => FEELS.find((x) => x.key === f)?.label;
  var askFeel = () => choose("How was the day?", FEELS.map((f) => ({ label: f.label, value: f.key })));
  var NO_NAMES = "No client names, no medicine.";
  function viewMe(app) {
    const now = app.now();
    const d = myDay(app.lines, app.world.day, now);
    return h(
      "div",
      { class: "me" },
      d.unended ? unended(app, d.unended) : "",
      shift(app, d, now),
      nums(app, d),
      h("h3", {}, "Counts"),
      h("p", { class: "hint" }, "Tap to add one. Hold to take one off."),
      h("div", { class: "tiles" }, COUNTS.map((c) => tile(app, d, c.key, c.label))),
      yards(app, d, now),
      pps(app, d),
      careDid(app),
      notes(app, d),
      h(
        "section",
        { class: "t" },
        h("p", { class: "saved" }, savedText(app)),
        h("button", { class: "wide", onclick: () => saveDay(app) }, "Save day file")
      ),
      d.start && !d.end ? h("button", { class: "primary wide endbtn", onclick: () => endShift(app, d) }, "End shift") : "",
      h("button", { class: "wide", onclick: () => {
        app.me.view = "alltime";
        app.render();
      } }, "All-time totals \u2192")
    );
  }
  function savedText(app) {
    const s5 = app.savedAt;
    if (!s5) return "No day file saved yet.";
    return dayOf(s5) === app.world.day ? `Day file saved ${t122(s5)}` : `Day file last saved ${md(dayOf(s5))} ${t122(s5)}`;
  }
  function shift(app, d, now) {
    if (!d.start) return h("button", { class: "primary wide", onclick: () => startShift(app) }, "Start shift");
    const end = d.end?.at;
    const len = hm(mins2(d.start.at, end ?? now));
    return h(
      "section",
      { class: "t shift" },
      h("p", { class: "big" }, end ? `${t122(d.start.at)} to ${t122(end)}` : `Started ${t122(d.start.at)}`),
      h("p", { class: "hint" }, end ? `${len} worked${feelOf(d.end?.feel) ? `. ${feelOf(d.end?.feel)}` : ""}` : `${len} so far`),
      h("button", { class: "small", onclick: () => fixShift(app, d) }, end ? "Fix" : "Fix a time")
    );
  }
  async function startShift(app) {
    app.undo(await app.act({ kind: "shift", what: "start" }), "Shift started");
    await askNums(app);
  }
  var NUMS = ["boarders", "group", "pps", "staff"];
  var numText = (n = {}) => Object.fromEntries([...NUMS.map((k) => [k, n[k] === void 0 ? "" : String(n[k])]), ["ward", n.ward ?? ""]]);
  async function askNums(app, cur = {}) {
    const f = await form("Today's numbers", [
      { key: "boarders", label: "Boarders", num: true, value: cur.boarders },
      { key: "group", label: "Boarders in group play", num: true, value: cur.group },
      { key: "pps", label: "PPS booked", num: true, value: cur.pps },
      { key: "staff", label: "Staff on", num: true, value: cur.staff },
      { key: "ward", label: "Ward (optional)", value: cur.ward }
    ], "Save", "For the whole hotel. Leave out any you don't know.");
    if (!f) return;
    if (NUMS.some((k) => f[k] && !/^\d{1,3}$/.test(f[k]))) {
      toast("Numbers only, like 20.", { red: true });
      return askNums(app, f);
    }
    const n = {};
    for (const k of NUMS) if (f[k]) n[k] = Number(f[k]);
    if (f.ward) n.ward = f.ward;
    await putNums(app, n);
  }
  async function putNums(app, n, msg) {
    const b = { kind: "daynums", ...n };
    const was = myDay(app.lines, app.world.day, app.now()).numsId;
    const has = Object.keys(b).length > 1;
    const bodies = [...was ? [{ kind: "void", of: was, why: has ? "changed" : "cleared" }] : [], ...has ? [b] : []];
    if (bodies.length) app.undo(await app.act(...bodies), msg ?? (has ? "Numbers saved" : "Numbers cleared"));
  }
  async function readTotals2(app) {
    const photo = await camera("Totals line at the bottom of the last page", void 0, true);
    if (!photo) return;
    const b = busy("Reading the totals...");
    let t;
    try {
      t = await Promise.race([readTotalsPhoto(photo, (i, of) => b.say(`Reading the totals... (${i} of ${of})`), b.stopped), b.stop]);
    } catch {
      b.done();
      toast("The reader isn't ready on this phone yet. Type the numbers.", { red: true });
      return;
    }
    b.done();
    if (t === "stop") return;
    if (!t) {
      toast("Couldn't read the totals. Try closer, or type them.", { red: true });
      return;
    }
    const head = h("p", { class: "hint" }, `Here ${t.here} \xB7 Arriving ${t.arriving} \xB7 Leaving ${t.leaving} \xB7 Staying tonight ${t.staying}`);
    const items = [{ label: `Boarders ${t.staying}`, value: t.staying, sub: "staying tonight" }];
    if (t.here !== t.staying) items.push({ label: `Boarders ${t.here}`, value: t.here, sub: "here now" });
    const pick = await choose("Boarders from the list", items, { head });
    if (pick === null) return;
    const cur = myDay(app.lines, app.world.day, app.now()).nums ?? {};
    await putNums(app, { ...cur, boarders: pick }, `Boarders ${pick}`);
  }
  function nums(app, d) {
    const read = h("button", { class: "small", onclick: () => readTotals2(app) }, "Read the totals");
    const inGroup2 = new Set(app.rosters.flatMap((r) => r.rows.filter((x) => x.run).map((x) => x.dog))).size;
    const fromRosters = inGroup2 ? h("p", { class: "sum" }, `Yard rosters: ${inGroup2} boarder${inGroup2 === 1 ? "" : "s"} in group play.`) : "";
    if (!d.nums) return d.start ? h("div", {}, h("div", { class: "btns" }, h("button", { onclick: () => askNums(app) }, "Add today's numbers"), read), fromRosters) : "";
    const n = d.nums;
    const parts = [
      n.boarders !== void 0 && `${n.boarders} boarders`,
      n.group !== void 0 && `${n.group} in group play`,
      n.pps !== void 0 && `${n.pps} PPS`,
      n.staff !== void 0 && `${n.staff} staff`,
      n.ward && `Ward ${n.ward}`
    ].filter(Boolean);
    return h(
      "section",
      { class: "t" },
      h("p", {}, parts.join(" \xB7 ")),
      dayHint(n).map((s5) => h("p", { class: "sum" }, s5)),
      fromRosters,
      h("div", { class: "btns" }, h("button", { class: "small", onclick: () => askNums(app, numText(n)) }, "Change"), read)
    );
  }
  function typed(s5, app, day, after, near2) {
    const at = parseClock(s5, app.now(), day, near2);
    if (!at) {
      toast("Type a time that has come, like 2:30 PM or 1430.", { red: true });
      return null;
    }
    if (after && Date.parse(at) <= Date.parse(after)) {
      toast(`It has to be after ${t122(after)}.`, { red: true });
      return null;
    }
    return at;
  }
  async function fixShift(app, d) {
    const which = d.end ? await choose("Fix which?", [
      { label: `Started ${t122(d.start.at)}`, value: "start" },
      { label: `Ended ${t122(d.end.at)}`, value: "end" },
      { label: `How the day felt: ${feelOf(d.end.feel) ?? "not said"}`, value: "feel" }
    ]) : "start";
    if (!which) return;
    if (which === "feel") {
      const feel = await askFeel();
      if (!feel || !d.end) return;
      app.undo(await app.act({ kind: "void", of: d.end.id, why: "feel fixed" }, { kind: "shift", what: "end", at: d.end.at, feel }), `The day was ${feelOf(feel).toLowerCase()}`);
      return;
    }
    const cur = which === "start" ? d.start : d.end;
    const f = await form(which === "start" ? "Started at" : "Ended at", [{ key: "t", label: "Time", value: t122(cur.at), hint: "Like 7:00 AM or 700" }]);
    if (!f) return;
    const at = typed(f.t, app, d.day, which === "end" ? d.start.at : void 0, cur.at);
    if (!at) return;
    if (which === "start" && d.end && Date.parse(at) >= Date.parse(d.end.at)) {
      toast(`It has to be before ${t122(d.end.at)}.`, { red: true });
      return;
    }
    const body = which === "start" ? { kind: "shift", what: "start", at } : { kind: "shift", what: "end", at, ...d.end?.feel ? { feel: d.end.feel } : {} };
    app.undo(await app.act({ kind: "void", of: cur.id, why: "time fixed" }, body), `${which === "start" ? "Start" : "End"} now ${t122(at)}`);
  }
  function unended(app, u) {
    return h(
      "div",
      { class: "banner amber" },
      h("span", {}, `The shift from ${md(u.day)} (started ${t122(u.at)}) was never ended.`),
      h("button", { class: "small", onclick: () => endEarlier(app, u) }, "End it")
    );
  }
  async function endEarlier(app, u) {
    const f = await form(`When did the ${md(u.day)} shift end?`, [{ key: "t", label: "Ended at", hint: "Like 9:00 PM or 2100" }]);
    if (!f) return;
    const at = typed(f.t, app, u.day, u.at);
    if (!at) return;
    const feel = await askFeel();
    if (!feel) return;
    const that = myDay(app.lines, u.day, app.now());
    const done3 = await closePps(app, that, at);
    if (!done3) return;
    const open = that.yards.at(-1);
    const bodies = [];
    if (open && !open.to) bodies.push({ kind: "yardtime", what: "stop", yard: open.yard, at: Date.parse(at) > Date.parse(open.from) ? at : open.from });
    bodies.push(...done3, { kind: "shift", what: "end", at, feel });
    app.undo(await app.act(...bodies), `${md(u.day)} shift ended at ${t122(at)}`);
  }
  async function closePps(app, d, by) {
    const open = d.pps.filter((r) => !r.end);
    if (!open.length) return [];
    const f = await form(
      "PPS still open",
      open.map((r, i) => ({ key: `p${i}`, label: `${nameOf(app, r.dog)} (since ${t122(r.start)})`, value: t122(by) })),
      "Save",
      "When was each one done? Clear a time to leave it open."
    );
    if (!f) return null;
    const out = [];
    for (const [i, r] of open.entries()) {
      const v = f[`p${i}`];
      if (!v) continue;
      const at = v === t122(by) ? by : typed(v, app, d.day, r.start, r.start);
      if (!at) return null;
      if (Date.parse(at) > Date.parse(by)) {
        toast(`It has to be by ${t122(by)}.`, { red: true });
        return null;
      }
      out.push({ kind: "pps", what: "end", dog: r.dog, at });
    }
    return out;
  }
  async function endShift(app, d) {
    const feel = await askFeel();
    if (!feel) return;
    const done3 = await closePps(app, d, stamp(app.now()));
    if (!done3) return;
    const open = d.yards.at(-1);
    const bodies = [];
    if (open && !open.to) bodies.push({ kind: "yardtime", what: "stop", yard: open.yard });
    bodies.push(...done3, { kind: "shift", what: "end", feel });
    const ls = await app.act(...bodies);
    await saveDay(app, true);
    const gone = cardsToDrop(await app.store.photoIds(), app.world.day, true, app.rosterDays);
    if (gone.length) await app.store.dropPhotos(gone);
    const cards = gone.filter((id) => id.startsWith("card-")).length;
    app.undo(ls, `Shift ended. Day file saved${cards ? `, ${cards} card photo${cards > 1 ? "s" : ""} deleted` : ""}.`);
  }
  var bumped;
  function tile(app, d, key, label3) {
    const c = d.counts[key];
    const n = key === "pps" ? d.ppsTotal : c.n;
    const sub2 = key === "dcout" || key === "dcin" ? `AM ${c.am} \xB7 PM ${c.pm}` : key === "pps" && d.ppsTotal > c.n ? `${d.ppsTotal - c.n} with a dog` : "";
    let timer = 0, armed = false, held = false, x = 0, y = 0;
    const bump = bumped?.key === key && Date.now() < bumped.until;
    const el = h("button", {
      class: "tile" + (bump ? " bump" : ""),
      "data-count": key,
      onclick: async () => {
        if (held) return;
        document.querySelectorAll(".toast").forEach((t) => t.remove());
        navigator.vibrate?.(15);
        bumped = { key, until: Date.now() + 500 };
        await app.act({ kind: "count", what: key });
      },
      oncontextmenu: (e) => e.preventDefault()
    }, h("span", { class: "tn" }, String(n)), h("span", { class: "tl" }, label3), sub2 ? h("small", {}, sub2) : "");
    const disarm = () => {
      clearTimeout(timer);
      armed = false;
      el.classList.remove("held");
    };
    const end = () => {
      if (held) setTimeout(() => {
        held = false;
      }, 400);
    };
    el.addEventListener("pointerdown", (e) => {
      disarm();
      held = false;
      x = e.clientX;
      y = e.clientY;
      el.classList.add("down");
      timer = window.setTimeout(() => {
        armed = held = true;
        el.classList.add("held");
        navigator.vibrate?.(30);
      }, 600);
    });
    el.addEventListener("pointermove", (e) => {
      if (Math.hypot(e.clientX - x, e.clientY - y) > 12) disarm();
    });
    el.addEventListener("pointercancel", () => {
      disarm();
      end();
      el.classList.remove("down");
    });
    el.addEventListener("pointerleave", () => {
      disarm();
      el.classList.remove("down");
    });
    el.addEventListener("pointerup", () => {
      const take = armed;
      disarm();
      end();
      el.classList.remove("down");
      if (take) takeOff(app, d, key, label3);
    });
    return el;
  }
  async function takeOff(app, d, key, label3) {
    const last = d.counts[key].last;
    if (!last) {
      toast(key === "pps" && d.ppsTotal ? "A PPS with a dog is on its row under PPS I did." : `${label3} is at 0.`);
      return;
    }
    bumped = { key, until: Date.now() + 500 };
    await app.act({ kind: "void", of: last, why: "taken off" });
  }
  function yards(app, d, now) {
    const last = d.yards.at(-1);
    const open = last && !last.to ? last : void 0;
    const age = open ? mins2(open.from, now) : 0;
    const yn = (id) => yardName(app.setup, id);
    const per = Object.entries(d.yardMins).filter(([, m]) => m > 0);
    return [
      h("h3", {}, "Time in the yards"),
      open ? h(
        "div",
        { class: "yrun" + (age >= 240 ? " long" : "") },
        h("div", {}, h("b", {}, yn(open.yard)), ` \xB7 ${hm(age)} since ${t122(open.from)}`),
        age >= 240 ? h("p", { class: "warn" }, `Still in ${yn(open.yard)}? Started ${t122(open.from)}.`) : "",
        h(
          "div",
          { class: "btns" },
          h("button", { class: "primary", onclick: async () => app.undo(await app.act({ kind: "yardtime", what: "stop", yard: open.yard }), `Out of ${yn(open.yard)}`) }, "Stop"),
          age >= 240 ? h("button", { onclick: () => stopEarlier(app, open) }, "Stopped earlier") : ""
        )
      ) : "",
      h("button", { class: "wide", onclick: () => startYard(app, open) }, open ? "Switch yard" : "Start yard time"),
      d.yards.filter((s5) => s5.to).map((s5) => h(
        "button",
        { class: "span", onclick: () => fixSpan(app, d, s5) },
        h("span", {}, yn(s5.yard)),
        h("small", {}, `${range(s5.from, s5.to)} \xB7 ${hm(mins2(s5.from, s5.to))}`)
      )),
      d.yardTotal ? h("p", { class: "why" }, `Total ${hm(d.yardTotal)}${per.length > 1 ? ` (${per.map(([y, m]) => `${yn(y)} ${hm(m)}`).join(", ")})` : ""}`) : ""
    ];
  }
  async function pickYardFor(app, title) {
    if (!app.setup.yards.length) {
      const f = await form(title, [{ key: "y", label: "Yard" }]);
      return f?.y || null;
    }
    const first = yardsToday(app);
    return choose(title, [
      ...first.map((y) => ({ label: y.name, value: y.id, sub: y.desc })),
      ...activeYards(app.setup.yards).filter((y) => !first.includes(y)).map((y) => ({ label: y.name, value: y.id, grey: true }))
    ]);
  }
  async function startYard(app, open) {
    const yard = await pickYardFor(app, "Which yard?");
    if (!yard) return;
    const bodies = [];
    if (open) bodies.push({ kind: "yardtime", what: "stop", yard: open.yard });
    bodies.push({ kind: "yardtime", what: "start", yard });
    app.undo(await app.act(...bodies), `In ${yardName(app.setup, yard)} from ${t122(stamp())}`);
  }
  async function stopEarlier(app, open) {
    const f = await form("Stopped at", [{ key: "t", label: "Time", hint: "Like 11:45 AM or 1145" }]);
    if (!f) return;
    const at = typed(f.t, app, dayOf(open.from), open.from);
    if (!at) return;
    app.undo(await app.act({ kind: "yardtime", what: "stop", yard: open.yard, at }), `Out of ${yardName(app.setup, open.yard)} at ${t122(at)}`);
  }
  async function fixSpan(app, d, s5) {
    const r = await choose(`${yardName(app.setup, s5.yard)}, ${range(s5.from, s5.to)}`, [
      { label: "Fix the times", value: "fix" },
      { label: "Remove it", value: "drop", warn: true }
    ]);
    if (!r) return;
    const voids = [{ kind: "void", of: s5.fromId, why: r === "fix" ? "time fixed" : "removed" }];
    if (s5.toId) voids.push({ kind: "void", of: s5.toId, why: r === "fix" ? "time fixed" : "removed" });
    if (r === "drop") {
      app.undo(await app.act(...voids), "Yard time removed");
      return;
    }
    const f = await form("Time in the yard", [
      { key: "from", label: "From", value: t122(s5.from) },
      { key: "to", label: "To", value: t122(s5.to) }
    ]);
    if (!f) return;
    const from = typed(f.from, app, d.day, void 0, s5.from);
    const to = from && typed(f.to, app, d.day, from, s5.to);
    if (!from || !to) return;
    const c = clash(d.yards, s5, from, to);
    if (c) {
      toast(`That runs into ${yardName(app.setup, c.yard)} (${c.to ? range(c.from, c.to) : `from ${t122(c.from)}`}). Fix that one first.`, { red: true });
      return;
    }
    app.undo(await app.act(
      ...voids,
      { kind: "yardtime", what: "start", yard: s5.yard, at: from },
      { kind: "yardtime", what: "stop", yard: s5.yard, at: to }
    ), "Times fixed");
  }
  function pps(app, d) {
    const extra = d.counts.pps.n;
    return [
      h("h3", {}, "PPS I did"),
      d.pps.length ? d.pps.map((r) => h(
        "button",
        { class: "ppsrow", onclick: () => ppsRow(app, d, r) },
        h("span", {}, h("b", {}, r.run ?? "-"), ` ${together(app, [r.dog, ...r.with ?? []])}`),
        h("small", {}, `${r.end ? range(r.start, r.end) : `since ${t122(r.start)}`}${r.where ? ` \xB7 ${yardName(app.setup, r.where)}` : ""}`)
      )) : h("p", { class: "hint" }, "Start a PPS on the dog's screen."),
      extra ? h("p", { class: "hint" }, `+${extra} with no dog, on the PPS tile.`) : ""
    ];
  }
  async function ppsRow(app, d, r) {
    const who = together(app, [r.dog, ...r.with ?? []]);
    const opts = [
      { label: `Open ${who}'s screen`, value: "open" },
      { label: `Fix start time (${t122(r.start)})`, value: "start" }
    ];
    if (r.end) opts.push({ label: `Fix end time (${t122(r.end)})`, value: "end" });
    const pick = await choose(who, opts);
    if (!pick) return;
    if (pick === "open") {
      app.openDog(r.dog);
      return;
    }
    await fixPps(app, d, r, pick);
  }
  async function fixPps(app, d, r, which) {
    const cur = which === "start" ? r.start : r.end;
    const f = await form(which === "start" ? "Started at" : "Ended at", [{ key: "t", label: "Time", value: t122(cur), hint: "Like 2:30 PM or 1430" }]);
    if (!f) return;
    const at = typed(f.t, app, d.day, which === "end" ? r.start : void 0, cur);
    if (!at) return;
    if (which === "start" && r.end && Date.parse(at) >= Date.parse(r.end)) {
      toast(`It has to be before ${t122(r.end)}.`, { red: true });
      return;
    }
    app.undo(await app.act(...ppsFix(r, which, at)), `${which === "start" ? "Start" : "End"} now ${t122(at)}`);
  }
  function careDid(app) {
    const done3 = careBoard(app.lines, app.world.day).filter((r) => r.done);
    if (!done3.length) return [];
    return [h("h3", {}, "Belly rubs & brushing"), done3.map((r) => h("p", { class: "ppsrow" }, together(app, [r.dog])))];
  }
  function notes(app, d) {
    return [
      h("h3", {}, "Notes"),
      BOXES.map((b) => {
        const ns = d.notes.filter((n) => n.box === b.key);
        return ns.length ? h(
          "div",
          { class: "nbox" },
          h("div", { class: "sect" }, b.label),
          ns.map((n) => h("button", { class: "nline", onclick: () => dropNote(app, n.id, n.text) }, n.text))
        ) : "";
      }),
      h("button", { class: "wide", onclick: () => addNote(app) }, "+ Note")
    ];
  }
  async function addNote(app) {
    const box = await choose("Which note?", BOXES.map((b) => ({ label: b.label, value: b.key })));
    if (!box) return;
    const f = await form(BOXES.find((b) => b.key === box).label, [{ key: "text", label: "Note" }], "Save", NO_NAMES);
    if (!f?.text) return;
    app.undo(await app.act({ kind: "shiftnote", box, text: f.text }), "Note saved");
  }
  async function dropNote(app, id, text) {
    const r = await choose(text, [{ label: "Keep it", value: "keep" }, { label: "Remove it", value: "drop", warn: true }]);
    if (r === "drop") app.undo(await app.act({ kind: "void", of: id, why: "removed" }), "Note removed");
  }

  // src/ui/intake.ts
  async function intake(app) {
    const exp = app.expected.filter((id2) => !app.world.visits.has(id2));
    const id = await pickDog(app, "Who came in?", exp.map((d) => ({ id: d, sub: "expected" })));
    if (id) await runAndYard(app, id, true);
  }
  async function runAndYard(app, id, takeIn) {
    const w = app.world;
    const d = w.dogs.get(id);
    const v = w.visits.get(id);
    const bodies = [];
    let group = true;
    let boarding = false;
    if (takeIn && (!v || v.homeAt)) {
      const s5 = await pickStay(app, id);
      if (!s5) return;
      group = s5.group;
      boarding = s5.stay === "boarder";
      bodies.push({ kind: "in", dog: id, ...s5 });
    }
    const onRoster = app.rosters.map((r) => ({ yard: r.yard, row: r.rows.find((x) => x.dog === id) })).find((x) => x.row);
    let run = v && !v.homeAt ? v.run : void 0;
    if (!run) {
      const last = d.lastRun?.run;
      const own = d.ownRun;
      const printed = onRoster?.row?.run;
      const item = (r, why) => ({ label: r, value: r, sub: whyRun(app, r, why, id), warn: !!noDogs(app, r) });
      for (; ; ) {
        const r = await choose(`Run for ${nameOf(app, id)}`, [
          ...own ? [item(own, "its permanent run")] : [],
          ...printed && printed !== own ? [item(printed, "on the yard roster")] : [],
          ...last && last !== printed && last !== own ? [item(last, "last time")] : [],
          { label: "Pick a run", value: "#pick" },
          { label: "Later", value: "#later" }
        ]);
        if (r === null) {
          if (bodies.length) await done(app, id, bodies);
          return;
        }
        if (r === "#later") break;
        const got = r === "#pick" ? await pickRunNum(app, `Run for ${nameOf(app, id)}`, last, id) : r;
        if (!got || await okRun(app, got)) {
          run = got ?? void 0;
          break;
        }
      }
      if (run) bodies.push({ kind: "place", dog: id, run });
    }
    if (boarding) {
      const st = await askStay(app);
      if (st) bodies.push({ kind: "board", dog: id, ...st });
    }
    const yard = group ? await pickYard(app, id, onRoster?.yard) : null;
    if (yard) bodies.push({ kind: "yard", dog: id, yard });
    await done(app, id, bodies);
  }
  async function done(app, id, bodies) {
    if (!bodies.length) return;
    const ls = await app.act(...bodies);
    const v = app.world.visits.get(id);
    const bits = [v?.run, v?.yard ? yardName(app.setup, v.yard) : ""].filter(Boolean).join(", ");
    app.undo(ls, `${nameOf(app, id)} in${bits ? `. ${bits}` : ""}`);
  }

  // src/ui/dog.ts
  function viewDog(app, id) {
    const w = app.world;
    const d = w.dogs.get(id);
    if (!d) return [h("div", { class: "top" }, h("button", { class: "back", onclick: () => app.openDog(null) }, "Back")), h("p", {}, "That dog is not here (undone?).")];
    const v = w.visits.get(id);
    const isIn3 = !!v && !v.homeAt;
    const where = shouldBe(w, id, app.now(), app.setup, groupOf(app, id));
    const card = cardText(app, d);
    const es = enemyStatus(w);
    const clash2 = es.sameYard.filter((c) => c.a === id || c.b === id);
    const foesIn = es.inBoth.filter(([a, b]) => a === id || b === id).map(([a, b]) => a === id ? b : a);
    const wk = weeksAway(w, id, w.day);
    const openPps2 = openPpsOf(myDay(app.lines, w.day, app.now()).pps, id);
    const onList = app.board?.rows.some((r) => r.dogs.includes(id));
    const ppsBtn = () => btn(openPps2 ? `PPS done (since ${clock(openPps2.start)})` : "PPS", () => pps2(app, id, openPps2), openPps2 ? "on" : "");
    const did = async (msg, ...b) => app.undo(await app.act(...b), msg);
    const btn = (text, fn, cls = "") => h("button", { class: cls, onclick: fn }, text);
    return [
      h("div", { class: "top" }, h("button", { class: "back", onclick: () => app.openDog(null) }, "Back"), h("b", {}, label(d))),
      h("div", { class: card.cls }, card.text),
      clash2.map((c) => h("div", { class: "foe-line red" }, `ENEMIES, ${yardName(app.setup, c.yard).toUpperCase()}: ${names(app, [c.a, c.b])}`)),
      foesIn.filter((f) => !clash2.some((c) => c.a === f || c.b === f)).map((f) => h("div", { class: "foe-line" }, `Enemy in: ${nameOf(app, f)}`)),
      h("button", { class: "facebtn", onclick: () => face(app, id), "aria-label": "Face photo" }, faceEl(app, d, d.face ? "big" : "mid")),
      h("h2", {}, label(d)),
      h("button", { class: "usual", onclick: () => usually(app, id) }, d.usual ? [stayIcon(d.usual), d.species === "cat" ? "Boarding cat" : USUAL[d.usual]] : "Daycare or boarding dog?"),
      d.species === "cat" && d.items?.length ? h("p", { class: "always" }, `Items: ${d.items.join(", ")}`) : "",
      d.archived ? h("p", { class: "why" }, `Archived: Runboard only has its ${d.archived} office card. Came in makes it a regular dog.`) : "",
      isIn3 ? h("p", { class: "run-line" }, runSinceText(app, id)) : "",
      isIn3 && v?.stay === "boarder" && v.depart ? h("p", { class: "run-line" + (v.depart < w.day ? " warn" : "") }, v.depart < w.day ? `Due out (was ${md(v.depart)})` : `Boarding to ${md(v.depart)}`) : "",
      isIn3 && v?.stay === "boarder" && v.services ? h("p", { class: "always" }, `Services: ${v.services}`) : "",
      isIn3 && v?.stay === "boarder" ? dtsSection(app, id, d) : "",
      d.ownRun && v?.run !== d.ownRun ? h("p", { class: "why" }, `Its permanent run is ${d.ownRun}.`) : "",
      where.note ? h("div", { class: "note" }, `Note: ${where.note}`) : "",
      h("p", { class: "where" + (where.grey ? " grey" : "") }, isIn3 || v?.homeAt ? `Should be: ${where.text}${where.note ? " (see note)" : ""}` : where.text),
      where.basis ? h("p", { class: "why" }, where.basis) : "",
      d.always ? h("p", { class: "always" }, d.always) : "",
      (d.office ?? []).map((o) => h("p", { class: "always office" }, officeText(o, w.day))),
      h(
        "div",
        { class: "btns" },
        isIn3 ? [
          ppsBtn(),
          btn("Pulled", () => pulled(app, id)),
          btn("Returned", () => did(`${label(d)} back to its yard`, { kind: "returned", dog: id })),
          btn(v?.run ? "Move run" : "Place in run", async () => {
            const r = await pickRunFor(app, id, d.lastRun?.run);
            if (r) did(`${label(d)} in ${r}`, { kind: "place", dog: id, run: r });
          }),
          btn(v?.yard ? `Yard: ${yardName(app.setup, v.yard)}` : "Set yard", async () => {
            const y = await pickYard(app, id);
            if (y) did(`${label(d)}: ${yardName(app.setup, y)}`, { kind: "yard", dog: id, yard: y });
          }),
          btn(v?.tags.has("lunch") ? "Lunch dog: on" : "Lunch dog", () => did("Saved", { kind: "tag", dog: id, tag: "lunch", on: !v?.tags.has("lunch") }), v?.tags.has("lunch") ? "on" : ""),
          btn(v?.tags.has("half") ? "Half day: on" : "Half day", () => did("Saved", { kind: "tag", dog: id, tag: "half", on: !v?.tags.has("half") }), v?.tags.has("half") ? "on" : ""),
          btn(v?.today ? "Edit today note" : "Note for today", () => note(app, id, "today")),
          btn(`Type: ${v?.stay === "boarder" ? v.group ? "Boarding, group play" : "Boarding" : "Daycare"}`, () => v?.stay === "boarder" ? boardEdit(app, id) : stay(app, id)),
          btn("Gone home", () => did(`${label(d)} gone home`, { kind: "home", dog: id }), "warn")
        ] : [
          btn("Came in", () => runAndYard(app, id, true), "primary"),
          // On today's PPS list but not taken in: the PPS can still be started here, with the list's run.
          onList || openPps2 ? ppsBtn() : null
        ],
        d.species === "cat" ? btn("Litter checked", () => did("Litter checked", { kind: "count", what: "litter", dog: id })) : null,
        d.species === "cat" ? btn("Items checked", () => did("Items checked", { kind: "count", what: "items", dog: id })) : null,
        d.species === "cat" ? btn(d.items?.length ? "Edit items" : "Items", () => catItems(app, id)) : null,
        h("button", { class: d.med ? "on" : "", disabled: !d.med, onclick: () => medication(app, id) }, d.med ? "Medication" : "Medication: not noted"),
        btn("Card on the door", () => cardPick(app, id)),
        btn("Enemies", () => enemies(app, id)),
        btn(d.ownRun ? `Permanent run: ${d.ownRun}` : "Permanent run", () => ownRun(app, id)),
        btn(d.face ? "New face photo" : "Face photo", () => face(app, id)),
        d.face ? btn("Re-take face", () => face(app, id, true)) : null,
        btn(d.always ? "Edit lasting note" : "Lasting note", () => note(app, id, "always")),
        d.office ? btn("Take off office note", () => offNote(app, id)) : null,
        btn("Name or letter", () => edit(app, id)),
        d.species !== "cat" ? btn("Mark as cat", () => did(`${label(d)} is a cat`, { kind: "dog-edit", dog: id, species: "cat" })) : null,
        doubles(app, d).length ? btn(`Entered twice? Another ${d.name} ${d.letter}`, async () => {
          await sameDog(app, id, doubles(app, d), d, id);
        }) : null
      ),
      h(
        "p",
        { class: "why" },
        `Visits: ${d.visits.length}${d.visits.length ? `, last ${weekday(d.visits.at(-1))} ${d.visits.at(-1).slice(5).replace("-", "/")}` : ""}`,
        wk ? `. Back after ${wk} weeks.` : "",
        v?.inAt && isIn3 ? `. In since ${clock(v.inAt)}.` : ""
      ),
      enemiesOf(w, id).length ? h("p", { class: "why" }, `Enemies: ${enemiesOf(w, id).map((e) => nameOf(app, e)).join(", ")}`) : ""
    ];
  }
  async function pps2(app, id, open) {
    if (open) {
      app.undo(await app.act({ kind: "pps", what: "end", dog: open.dog }), "PPS done. Mark the DTS.");
      return;
    }
    await startPps(app, id, app.board?.rows.find((r) => r.dogs.includes(id)));
  }
  async function startPps(app, id, row) {
    const mine = myDay(app.lines, app.world.day, app.now()).pps;
    const busyWith = [id, ...row?.dogs ?? []].map((d) => openPpsOf(mine, d)).find(Boolean);
    if (busyWith) {
      toast(`Your PPS with ${together(app, [busyWith.dog, ...busyWith.with ?? []])} is still open. Tap Done first.`);
      return;
    }
    let where;
    if (app.setup.yards.length) {
      const first = yardsToday(app);
      const r = await choose(`PPS with ${nameOf(app, id)}: where?`, [
        ...first.map((y) => ({ label: y.name, value: y.id })),
        ...activeYards(app.setup.yards).filter((y) => !first.includes(y)).map((y) => ({ label: y.name, value: y.id, grey: true })),
        { label: "Not noted", value: "#none", grey: true }
      ]);
      if (!r) return;
      if (r !== "#none") where = r;
    }
    const run = app.world.visits.get(id)?.run ?? row?.run;
    const others = row?.dogs.filter((d) => d !== id) ?? [];
    app.undo(await app.act({ kind: "pps", what: "start", dog: id, ...others.length ? { with: others } : {}, ...run ? { run } : {}, ...where ? { where } : {} }), `PPS started ${clock(stamp())}`);
  }
  async function pulled(app, id) {
    const v = app.world.visits.get(id);
    const r = await choose(`Pulled: ${nameOf(app, id)}`, [
      { label: v?.run ? `To its run, ${v.run}` : "To its run", value: "#run", sub: "Lunch or a break" },
      { label: "Somewhere else", value: "#else", sub: "Like LSB" },
      ...app.board ? [{ label: "Out of group play today", value: "#pps", sub: "It goes on the PPS list" }] : []
    ]);
    if (!r) return;
    if (r === "#pps") return outToPps(app, id);
    let to;
    if (r === "#else") {
      const f = await form("Where to?", [{ key: "to", label: "Where", upper: true }]);
      if (!f?.to) return;
      to = f.to;
    }
    app.undo(await app.act({ kind: "pulled", dog: id, ...to ? { to } : {} }), `${nameOf(app, id)} pulled`);
  }
  async function outToPps(app, id) {
    const b = app.board, half = halfAt(stamp(app.now())), row = b.rows.find((r) => r.dogs.includes(id)), step = row?.halves[half]?.step;
    const pulled2 = { kind: "pulled", dog: id };
    const name = nameOf(app, id);
    if (row && step && step !== "off") {
      app.undo(await app.act(pulled2, ...outOfGroup(row, half)), `${name} pulled. ${step === "done" ? `Its ${half.toUpperCase()} PPS is already done` : "On the PPS list"}`);
      return;
    }
    let add = [half];
    if (half === "am" && !row) {
      const got = await choose(`PPS for ${name}: which?`, [{ label: "AM", value: "am" }, { label: "PM", value: "pm" }, { label: "AM and PM", value: "both" }]);
      if (!got) return;
      add = got === "both" ? ["am", "pm"] : [got];
    }
    const { rows, marks } = withHalves(b, id, add, app.world.visits.get(id)?.run);
    app.undo(await app.act(pulled2, { kind: "ppslist", day: app.world.day, photo: b.photo, rows }, ...marks), `${name} pulled. On the PPS list, ${add.join(" and ").toUpperCase().replace("AND", "and")}`);
  }
  async function note(app, id, keep) {
    const d = app.world.dogs.get(id);
    const cur = keep === "today" ? app.world.visits.get(id)?.today : d.always;
    const f = await form(keep === "today" ? "Note for today" : "Lasting note", [
      { key: "text", label: keep === "today" ? "Cleared at the new day" : "Stays, like how to tell it apart", value: cur ?? "" }
    ], "Save", "No client names, no medicine. Leave it empty to clear it.");
    if (!f || f.text === (cur ?? "")) return;
    app.undo(await app.act({ kind: "note", dog: id, keep, text: f.text }), f.text ? "Note saved" : "Note cleared");
  }
  function medication(app, id) {
    const m = app.world.dogs.get(id).med;
    const sheet = h(
      "div",
      { class: "sheet pick" },
      h("div", { class: "top" }, h("button", { class: "back", "data-cancel": "", onclick: () => sheet.remove() }, "Close"), h("b", {}, `Medication: ${nameOf(app, id)}`)),
      h("p", { class: "door" }, m.day === app.world.day ? "From today's sheet. The paper is the record." : `From the ${md(m.day)} sheet. It may have changed: check today's paper.`),
      h("ul", { class: "medlist" }, m.rows.map((r) => h("li", {}, r.time ? h("b", {}, short12(r.time)) : null, r.text))),
      m.part ? h("p", { class: "hint" }, m.part) : null
    );
    document.body.append(sheet);
  }
  async function offNote(app, id) {
    const ns = app.world.dogs.get(id).office ?? [];
    const n = await choose(`Take off which note? ${nameOf(app, id)}`, ns.map((o) => ({ label: officeText(o, app.world.day), value: o, warn: true })));
    if (n) app.undo(await app.act({ kind: "note", dog: id, keep: "office", year: n.year, text: "" }), "Office note taken off");
  }
  async function cardPick(app, id) {
    const r = await choose("Card on the door, as you saw it", [
      { label: "Red card", value: "red", warn: true },
      { label: "Yellow card", value: "yellow" },
      { label: "Remove the mark", value: "none", sub: 'Back to "Check the door."' }
    ]);
    if (!r) return;
    app.undo(await app.act({ kind: "mark", dog: id, card: r === "none" ? null : r }), "Card saved");
  }
  async function ownRun(app, id) {
    const d = app.world.dogs.get(id);
    const v = app.world.visits.get(id);
    const now = v && !v.homeAt ? v.run : void 0;
    const last = d.lastRun?.run;
    const r = await choose(`Permanent run for ${nameOf(app, id)}`, [
      ...now && now !== d.ownRun ? [{ label: now, value: now, sub: "in it now" }] : [],
      ...last && last !== now && last !== d.ownRun ? [{ label: last, value: last, sub: "last time" }] : [],
      { label: "Pick a run", value: "#pick" },
      ...d.ownRun ? [{ label: "Remove the mark", value: "#none", sub: `${d.ownRun} now`, warn: true }] : []
    ]);
    if (!r) return;
    if (r === "#none") {
      app.undo(await app.act({ kind: "own", dog: id }), "Permanent run removed");
      return;
    }
    const run = r === "#pick" ? await pickRunNum(app, `Permanent run for ${nameOf(app, id)}`, void 0, id) : r;
    if (run && run !== d.ownRun) app.undo(await app.act({ kind: "own", dog: id, run }), `${run} is ${nameOf(app, id)}'s permanent run`);
  }
  async function stay(app, id) {
    const s5 = await pickStay(app, id);
    if (s5) app.undo(await app.act({ kind: "in", dog: id, ...s5 }), "Saved");
  }
  async function boardEdit(app, id) {
    const v = app.world.visits.get(id);
    const r = await choose("Boarding stay", [
      { label: "Arrival, departure, services", value: "stay" },
      { label: "Change run", value: "run" },
      { label: "Change type", value: "type" }
    ]);
    if (!r) return;
    if (r === "type") return stay(app, id);
    if (r === "run") {
      const run = await pickRunFor(app, id, v?.run ?? app.world.dogs.get(id)?.lastRun?.run);
      if (run) app.undo(await app.act({ kind: "place", dog: id, run }), `${nameOf(app, id)} in ${run}`);
      return;
    }
    const st = await askStay(app, { arrive: v?.arrive, depart: v?.depart, services: v?.services });
    if (st) app.undo(await app.act({ kind: "board", dog: id, ...st }), "Stay saved");
  }
  function dtsSection(app, id, d) {
    const has = !!d.dts;
    return h(
      "div",
      { class: "dtsrow" },
      has ? dtsThumb(app, id, d.dts.photo) : null,
      h("button", { class: "dtsbtn", onclick: () => addDts(app, id) }, has ? "New DTS photo" : "Add today's DTS")
    );
  }
  function dtsThumb(app, id, photo) {
    const el = h("button", { class: "dts", onclick: () => showDts(app, id, photo), "aria-label": "DTS photo" }, "\u2026");
    app.thumb(photo, "thumb").then((url) => {
      el.replaceChildren(url ? h("img", { class: "dts", src: url, alt: "DTS" }) : h("span", { class: "why" }, "photo missing \u2014 add a new one"));
    });
    return el;
  }
  async function addDts(app, id) {
    const photo = await app.shoot({ for: "dts", dog: id }, `DTS: ${nameOf(app, id)}`);
    if (!photo) return;
    app.undo(await app.act({ kind: "dts", dog: id, day: app.world.day, photo }), "DTS saved", [photo]);
  }
  async function showDts(app, id, photo) {
    const url = await app.thumb(photo, "full");
    const sheet = h(
      "div",
      { class: "sheet pick" },
      h("div", { class: "top" }, h("button", { class: "back", "data-cancel": "", onclick: () => sheet.remove() }, "Close"), h("b", {}, `DTS: ${nameOf(app, id)}`)),
      url ? h("img", { class: "dts-full", src: url, alt: "DTS" }) : h("p", { class: "why" }, "That photo is missing. Add a new one.")
    );
    document.body.append(sheet);
  }
  async function usually(app, id) {
    const d = app.world.dogs.get(id);
    const r = await choose(`What does ${label(d)} come for?`, [
      { label: USUAL.daycare, value: "daycare", pic: stayIcon("daycare"), sub: "Even if it boards too" },
      { label: USUAL.boarder, value: "boarder", pic: stayIcon("boarder"), sub: "Only boards" }
    ]);
    if (r && r !== d.usual) app.undo(await app.act({ kind: "dog-edit", dog: id, usual: r, set: true }), `${label(d)}: ${USUAL[r].toLowerCase()}`);
  }
  async function catItems(app, id) {
    const d = app.world.dogs.get(id);
    const f = await form("Items", [
      { key: "items", label: "Items", value: (d.items ?? []).join(", "), hint: "Like blanket, toy. Separate with commas. Blank clears." }
    ], "Save", "Generic words only, no client names.");
    if (!f) return;
    const items = f.items.split(/[,\n]/).map((s5) => s5.trim()).filter(Boolean);
    app.undo(await app.act({ kind: "items", dog: id, items }), items.length ? "Items saved" : "Items cleared");
  }
  async function enemies(app, id) {
    const w = app.world;
    const pairs = w.enemies.filter((p) => p.a === id || p.b === id);
    const r = await choose(`Enemies of ${nameOf(app, id)}`, [
      ...pairs.map((p) => {
        const o = p.a === id ? p.b : p.a;
        return { label: nameOf(app, o), value: o, sub: `from ${p.from === "office" ? "the office card" : p.from}. Tap to remove` };
      }),
      { label: "+ Add an enemy", value: "#add" }
    ]);
    if (!r) return;
    if (r !== "#add") {
      const sure = await choose(`Remove ${nameOf(app, r)} as an enemy?`, [{ label: "Keep it", value: "no" }, { label: "Remove", value: "yes", warn: true }]);
      if (sure === "yes") app.undo(await app.act({ kind: "enemy", a: id, b: r, from: "lead", on: false }), "Enemy removed");
      return;
    }
    const other = await pickDog(app, `Enemy of ${nameOf(app, id)}`, []);
    if (!other || other === id) return;
    const from = await choose("Where is it from?", [
      { label: "The sheet", value: "sheet" },
      { label: "A lead said", value: "lead" },
      { label: "I saw it", value: "seen" }
    ]);
    if (!from) return;
    app.undo(await app.act({ kind: "enemy", a: id, b: other, from, on: true }), `${names(app, [id, other])}: enemies`);
  }
  async function face(app, id, fresh = false) {
    const d = app.world.dogs.get(id);
    if (d.face && !fresh) {
      const r = await choose(`Face: ${nameOf(app, id)}`, [
        { label: "Crop the current photo", value: "#crop" },
        { label: "Take a new photo", value: "#new" }
      ]);
      if (!r) return;
      if (r === "#crop") {
        const cur = await app.store.getPhoto(d.face, "full");
        if (!cur) {
          toast("That photo is missing. Take a new one.");
          return;
        }
        const cropped = await cropFace(cur);
        if (!cropped) return;
        const pid = `face-${Date.now().toString(36)}`;
        await app.store.putPhoto(pid, cropped, await shrink(cropped, 240));
        app.undo(await app.act({ kind: "face", dog: id, photo: pid }), "Face saved", [pid]);
        return;
      }
    }
    const photo = await app.shoot({ for: "face", dog: id }, `Face: ${nameOf(app, id)}`, cropFace);
    if (photo) app.undo(await app.act({ kind: "face", dog: id, photo }), "Face saved", [photo]);
  }
  var doubles = (app, d) => twinsOf(app.world, d.id, d.name, d.letter).filter((t) => !(t.tell && d.tell && t.tell.toLowerCase() !== d.tell.toLowerCase()) && !enemiesOf(app.world, d.id).includes(t.id));
  function standsText(app, d) {
    const v = app.world.visits.get(d.id);
    const now = v && !v.homeAt ? ["In now", v.run, v.yard ? yardName(app.setup, v.yard) : ""].filter(Boolean).join(", ") : "Not in";
    return [now, `${d.visits.length} visit${d.visits.length === 1 ? "" : "s"}`, d.archived ? `${d.archived} office card` : "", d.always ?? ""].filter(Boolean).join(". ");
  }
  async function sameDog(app, id, twins, as, keep) {
    const w = app.world, d = w.dogs.get(id);
    const foes = enemiesOf(w, id);
    const both2 = twins.filter((t) => app.rosters.some((r) => [id, t.id].every((x) => r.rows.some((y) => y.dog === x))));
    const got = await choose(`Same dog? ${as.name} ${as.letter}`, [
      ...twins.filter((t) => !foes.includes(t.id)).map((t) => ({ label: `Same dog as ${label(t)}: combine`, value: t.id, sub: standsText(app, t), pic: faceEl(app, t, "mid") })),
      { label: "No, another dog", value: "#another", sub: keep ? "Changes nothing" : "Say how to tell them apart" }
    ], { head: h(
      "div",
      { class: "why" },
      faceEl(app, d, "mid"),
      h("p", { class: "hint" }, `${keep ? "This one" : `You are renaming this one, ${label(d)}`}. ${standsText(app, d)}.`),
      h("p", { class: "hint" }, `${keep ? "There is also" : "You already have"} ${twins.length === 1 ? keep ? "another" : "a" : `${twins.length}:`} ${twins.map((t) => label(t)).join(", ")}. Combining keeps the visits and notes of both, and one face.`),
      both2.length ? h("p", { class: "foe-line" }, "Both are on the same yard roster today, so they may be two dogs.") : null,
      twins.some((t) => foes.includes(t.id)) ? h("p", { class: "foe-line" }, "One marked as its enemy is not offered.") : null
    ) });
    if (!got) return null;
    if (got === "#another") return "another";
    const [from, into] = keep ? [got, id] : [id, got];
    const ls = await app.act(...combineBodies(app.log, app.setup, app.world.day, from, into, as.tell));
    app.openDog(into);
    app.undo(ls, `Combined: one ${nameOf(app, into)} now`);
    return "combined";
  }
  async function edit(app, id) {
    const d = app.world.dogs.get(id);
    let cur = { name: d.name, letter: d.letter, tell: d.tell ?? "" };
    let tellNeeded = false;
    for (; ; ) {
      const f = await form("Name or letter", [
        { key: "name", label: "Dog name", value: cur.name },
        { key: "letter", label: "First letter of the family name", value: cur.letter, max: 1, upper: true },
        { key: "tell", label: tellNeeded ? "How to tell them apart (needed)" : "How to tell apart", value: cur.tell }
      ], "Save", "No client names, no medicine.");
      if (!f || !f.name || !f.letter) return;
      cur = f;
      const name = f.name.replace(/\s+/g, " ");
      const letter = f.letter.toUpperCase();
      const twins = twinsOf(app.world, id, name, letter);
      if (twins.length && (name.toLowerCase() !== d.name.toLowerCase() || letter !== d.letter)) {
        const apart = !!f.tell && !twins.some((t) => t.tell?.toLowerCase() === f.tell.toLowerCase());
        if (!tellNeeded) {
          const said = await sameDog(app, id, twins, { name, letter, tell: f.tell });
          if (said === "combined") return;
          if (!said) continue;
        }
        if (!apart) {
          tellNeeded = true;
          continue;
        }
      }
      const b = { kind: "dog-edit", dog: id };
      if (name !== d.name) b.name = name;
      if (letter !== d.letter) b.letter = letter;
      if (f.tell !== (d.tell ?? "")) b.tell = f.tell;
      if (Object.keys(b).length > 2) app.undo(await app.act(b), "Saved");
      return;
    }
  }

  // src/ui/pps.ts
  async function fileUnder(app, photo, day) {
    if (photo.startsWith(`pps-${day}-`)) return photo;
    const id = `pps-${day}-${Date.now().toString(36)}`;
    await app.store.putPhoto(id, await app.store.getPhoto(photo, "full"), await app.store.getPhoto(photo, "thumb"));
    return id;
  }
  async function ppsPhoto(app) {
    const photo = await app.shoot({ for: "pps" }, "PPS list");
    if (!photo) return;
    const blob = await app.store.getPhoto(photo, "full");
    const b = busy("Reading the PPS list...");
    let got = { rows: [], unread: [], pics: /* @__PURE__ */ new Map() };
    let note2 = "";
    try {
      const r = await Promise.race([readPpsPhoto(blob, regulars(app.world), app.world.sides.map((s5) => s5.name), (i, of) => b.say(`Reading the PPS list... (${i} of ${of})`), b.stopped), b.stop]);
      if (r === "stop") note2 = "Reading stopped. Add a pet, or Save keeps the photo.";
      else got = r;
    } catch {
      note2 = "The reader isn't ready on this phone yet. Add a pet, or Save keeps the photo.";
    }
    b.done();
    const saved = await check3(app, got, note2);
    if (!saved) {
      await app.store.dropPhotos([photo]);
      return;
    }
    const kept = await fileUnder(app, photo, saved.day);
    const { rows: rowsKept, marks } = withGroup(ppsBoard(app.lines, saved.day), toListRows(saved.items));
    app.undo(await app.act({ kind: "ppslist", day: saved.day, photo: kept, rows: rowsKept }, ...saved.day === app.world.day ? marks : [], ...backBodies(app.world, rowsKept.flatMap((r) => r.dogs))), `PPS list saved for ${md(saved.day)}`);
    if (kept !== photo) await app.store.dropPhotos([photo]);
    if (saved.day === app.world.day && !app.pps) openPps(app);
  }
  async function addToList(app) {
    const id = await pickDog(app, "Add a pet to the list", []);
    if (!id) return;
    const on = () => app.board.rows.some((r) => r.dogs.includes(id));
    if (on()) {
      toast(`${nameOf(app, id)} is on this list already`);
      return;
    }
    const d = app.world.dogs.get(id), run = app.world.visits.get(id)?.run;
    const got = await check3(
      app,
      { rows: [], unread: [], pics: /* @__PURE__ */ new Map() },
      "",
      { names: [{ name: d.name, letter: d.letter, dog: id, choices: [id] }], ...run ? { run } : {}, am: false, pm: false, mh: false, ew: false, on: true }
    );
    if (!got || !app.board || on()) return;
    const b = app.board, rows = toListRows(got.items);
    app.undo(await app.act({ kind: "ppslist", day: got.day, photo: b.photo, rows: [...b.rows.map(({ halves: _h, ...r }) => r), ...rows] }, ...backBodies(app.world, [id])), `${nameOf(app, id)} added to the PPS list`);
  }
  async function editPps(app, row) {
    if (!app.board) return;
    const names2 = row.dogs.map((d) => {
      const dog = app.world.dogs.get(d);
      return { name: dog.name, letter: dog.letter, dog: d, choices: [d] };
    });
    const only = {
      names: names2,
      am: row.am,
      pm: row.pm,
      mh: row.mh,
      ew: row.ew,
      on: true,
      ...row.run ? { run: row.run } : {},
      ...row.leave ? { leave: row.leave } : {},
      ...row.arrive ? { arrive: row.arrive } : {},
      ...row.ewAfter ? { ewAfter: row.ewAfter } : {},
      ...row.note ? { note: true } : {},
      ...row.gp ? { gp: true } : {}
    };
    const got = await check3(app, { rows: [], unread: [], pics: /* @__PURE__ */ new Map() }, "", only, true);
    if (!got || !app.board) return;
    const edited = toListRows(got.items)[0];
    if (!edited) return;
    const rows = withRow(app.board, row.dogs[0], edited);
    app.undo(await app.act({ kind: "ppslist", day: got.day, photo: app.board.photo, rows }, ...backBodies(app.world, row.dogs)), `${nameOf(app, row.dogs[0])} changed on the PPS list`);
  }
  var rowCount = (n) => `${n} row${n === 1 ? "" : "s"}`;
  async function nextList(app) {
    const b = app.nextPps, day = daysBefore(app.world.day, -1), title = `PPS list for ${md(day)}`;
    const got = await choose(title, [{ label: "See it", value: "see" }, { label: "New photo", value: "new" }, { label: "Take it off", value: "off", warn: true }]);
    if (got === "see") {
      const on = b.rows.map((r) => `${together(app, r.dogs)} (${[r.run, r.am && "AM", r.pm && "PM", r.ew && "EW", r.gp && "group play", r.mh && "Manager Handle", r.note && NOTE].filter(Boolean).join(", ")})`);
      await viewPhoto(app, { photo: b.photo, title, hint: `On it: ${on.join("; ") || "no dogs saved from it"}.` });
    } else if (got === "new") await ppsPhoto(app);
    else if (got === "off") {
      const all = app.lines.filter((l) => l.kind === "ppslist" && listDay(l) === day);
      app.undo(await app.act(...all.map((l) => ({ kind: "void", of: l.id }))), `${title} taken off`);
    }
  }
  var NOTE = "note on the paper";
  var timesText = (it) => [
    it.leave ? `leaves ${short12(it.leave)}` : "",
    it.arrive ? `arrives ${short12(it.arrive)}` : "",
    it.ewAfter ? `EW after ${short12(it.ewAfter)}` : ""
  ].filter(Boolean).join(" \xB7 ");
  var allMatched = allNamed;
  function check3(app, { rows, unread, pics, date, loose }, note2, only, editing = false) {
    return new Promise((resolve) => {
      const list = h("div", { class: "rlist" });
      const finish = (v) => {
        sheet.remove();
        resolve(v);
      };
      const today2 = app.world.day, days = [today2, daysBefore(today2, -1)];
      const dayName = (d) => `${d === today2 ? "Today" : "Tomorrow"}, ${md(d)}`;
      const savedFor = (d) => (ppsBoard(app.lines, d)?.rows ?? []).map((r) => ({ ...r, gp: gpNow(r) }));
      const read = only ? [only] : itemsFromRead([...rows, ...unread]), paper = date ? `${Number(date.slice(0, 2))}/${Number(date.slice(3))}` : "";
      let day = only ? today2 : paperDay(date, today2), items = read;
      const setDay = (d) => {
        day = d;
        items = d ? mergeRetake(savedFor(d), read, byId()) : read;
        const says = !paper ? day ? "" : "The date on the paper wasn't read. Pick the day." : !paperDay(date, today2) ? `The paper says ${paper}.${day ? "" : " Pick the day."}` : `The paper says ${paper}.`;
        const other = !!paper && !!day && day.slice(5) !== date;
        which.replaceChildren(
          h("b", {}, "Which day is this list for?"),
          h("span", { class: "seg full" }, days.map((x) => h("button", { class: x === day ? "on" : "", "aria-pressed": x === day ? "true" : "false", onclick: () => setDay(x) }, dayName(x)))),
          says ? h("p", { class: `hint${other || !day ? " pnote" : ""}` }, says) : "",
          day && savedFor(day).length ? h("p", { class: "hint" }, `A list is already saved for ${md(day)}. This photo adds to it.`) : ""
        );
        fill();
      };
      const which = h("div", { class: "pday" });
      const pic = (it, k) => {
        const p = it.at === void 0 ? void 0 : pics.get(it.at);
        return p ? h("img", { class: "daypic", src: p[k], alt: k === "name" ? "The run and name on the paper" : "The note on the paper" }) : null;
      };
      const byId = () => new Map([...app.world.dogs.values()].map((x) => [x.id, x]));
      const give = (it, n, id) => {
        const other = items.find((o) => o !== it && o.names.some((x) => x.dog === id)) ?? (it.names.some((x) => x !== n && x.dog === id) ? it : void 0);
        if (other && !other.missed) {
          toast(`${nameOf(app, id)} is on this list already`);
          return;
        }
        if (!it.names.includes(n)) it.names.push(n);
        Object.assign(n, { dog: id, choices: [id] });
        it.on = allMatched(it);
        if (other && it.on) {
          const [joined] = mergeRetake(toListRows([{ ...other, on: true }]), [it], byId());
          items = items.filter((o) => o !== other).map((o) => o === it ? joined : o);
        }
        fill();
      };
      const whoIs = async (it, n) => {
        const id = await pickDog(app, "Who is it?", [], { head: pic(it, "name") ?? void 0, ...n.name ? { prefill: () => ({ name: n.name, letter: n.letter }) } : {} });
        if (id) give(it, n, id);
      };
      const rowLetter = (it) => it.names.map((n) => n.dog && app.world.dogs.get(n.dog)?.letter).find(Boolean) ?? "";
      const addDog = async (it) => {
        const letter = rowLetter(it);
        const id = await pickDog(app, "Add a dog to this row", [], { head: pic(it, "name") ?? void 0, prefill: () => ({ name: "", letter }) });
        if (id) give(it, { name: "", letter, choices: [] }, id);
      };
      const row = (it) => {
        const box = h("input", { type: "checkbox", "aria-label": "Keep this row", disabled: !allMatched(it) });
        box.checked = it.on && allMatched(it);
        box.addEventListener("change", () => {
          it.on = box.checked;
        });
        const canRemove = !only && it.names.length > 1;
        const nameEl = (n) => {
          if (n.dog) return h("span", { class: "pname" }, nameOf(app, n.dog));
          if (n.choices.length > 1) {
            return h("button", { class: "pfix", onclick: async () => {
              const d = await choose(`Which ${n.name} ${n.letter}?`, n.choices.map((c) => ({ label: nameOf(app, c), value: c, sub: app.world.dogs.get(c)?.tell })), { head: pic(it, "name") ?? void 0 });
              if (d) give(it, n, d);
            } }, `Which ${n.name} ${n.letter}?`);
          }
          const t = newText(app, n.name, n.letter);
          return h(
            "span",
            { class: "pnew" },
            t.ask,
            h("button", { class: "pfix", onclick: async () => {
              const id = await newDog(app, { name: n.name, letter: n.letter });
              if (id) give(it, n, id);
            } }, t.add),
            h("button", { class: "pfix", onclick: () => whoIs(it, n) }, "Who is it?")
          );
        };
        const names2 = it.names.map((n) => canRemove ? h("span", { class: "pitem" }, nameEl(n), h("button", { class: "pfix px", "aria-label": `Remove ${n.dog ? nameOf(app, n.dog) : "this dog"}`, onclick: () => {
          dropName(it, n);
          fill();
        } }, "\u2715")) : nameEl(n));
        if (!it.names.length) names2.push(h("span", { class: "pnew" }, "Couldn't read this one", h("button", { class: "pfix", onclick: () => whoIs(it, { name: "", letter: "", choices: [] }) }, "Who is it?")));
        if (!only && it.names.length) names2.push(h("button", { class: "pfix padd", onclick: () => addDog(it) }, "+ add a dog"));
        const unsure = !allMatched(it) || !it.run && !!pics.get(it.at ?? -1)?.run;
        const tog = (k, label3) => h("button", {
          class: `tog${it[k] ? " on" : ""}`,
          "aria-pressed": it[k] ? "true" : "false",
          onclick: () => {
            it[k] = !it[k];
            fill();
          }
        }, label3);
        const catRow = it.names.length > 0 && it.names.every((n) => !!n.dog && app.world.dogs.get(n.dog)?.species === "cat");
        const times = timesText(it);
        return h(
          "div",
          { class: `prow${it.missed ? " missed" : ""}` },
          h("label", { class: "ptop" }, box, h("span", { class: "pnames" }, names2)),
          unsure ? pic(it, "name") : null,
          h(
            "div",
            { class: "ptogs" },
            h("button", { class: "prun", onclick: async () => {
              const r = await pickRun(app, "Run on the list", it.run);
              if (r) {
                it.run = r;
                fill();
              }
            } }, it.run ?? "Run"),
            tog("am", "AM"),
            tog("pm", "PM"),
            tog("mh", "MH"),
            catRow ? null : tog("ew", "EW"),
            tog("gp", "GP")
          ),
          h("button", { class: "ptimes", onclick: async () => {
            const f = await form("Times on the list", [
              { key: "leave", label: "Leaving", value: it.leave ? short12(it.leave) : "", hint: "Like 11 AM. Blank clears it." },
              { key: "arrive", label: "Arriving", value: it.arrive ? short12(it.arrive) : "", hint: "Like 2 PM" },
              { key: "ewAfter", label: "EW after", value: it.ewAfter ? short12(it.ewAfter) : "", hint: "Like 3 PM" }
            ]);
            if (!f) return;
            for (const k of ["leave", "arrive", "ewAfter"]) {
              const t = noteTime(f[k]);
              if (t) it[k] = t;
              else delete it[k];
            }
            fill();
          } }, times || "Times"),
          it.note ? h("small", { class: "pnote" }, "There is a note on the paper. Check it.") : null,
          it.note ? pic(it, "note") : null,
          it.missed ? h("small", {}, "not on the new photo") : null
        );
      };
      const blanks = h("p", { class: "hint pnote" });
      const fill = () => {
        list.replaceChildren(...items.map(row), items.length ? "" : h("p", { class: "empty" }, "No rows yet."));
        const n = items.filter((it) => !it.names.length).length;
        blanks.hidden = !n;
        blanks.textContent = n ? `${n} row${n === 1 ? " has" : "s have"} an X but no name that could be read. Tap Who is it? on ${n === 1 ? "it" : "each"}, or it is not saved.` : "";
      };
      const add = h("button", { class: "wide", onclick: async () => {
        const id = await pickDog(app, "Add a pet to the list", []);
        if (!id) return;
        const d = app.world.dogs.get(id);
        const it = { names: [{ name: d.name, letter: d.letter, dog: id, choices: [id] }], am: false, pm: false, mh: false, ew: false, on: true };
        read.push(it);
        if (items !== read) items.push(it);
        fill();
      } }, "Add a pet");
      const sheet = h(
        "div",
        { class: "sheet pick ppscheck" },
        h("div", { class: "top" }, h("button", { class: "back", "data-cancel": "", onclick: () => finish(null) }, "Cancel"), h("b", {}, only ? editing ? "Edit the PPS" : "Add to the PPS list" : "PPS list")),
        only ? null : which,
        h("p", { class: "hint" }, only ? editing ? "Turn AM, PM or EW on or off for this dog." : "Turn on what the paper says for this dog." : note2 || (read.length ? "Check each row against the paper. It can't read handwriting. GP: in group play, so no PPS." : "No names read. Add a pet, or Save keeps the photo.")),
        loose && read.length ? h("p", { class: "hint pnote" }, "The table on the paper wasn't found, so notes are not pointed out. Read every note on the paper.") : null,
        blanks,
        list,
        only ? null : add,
        h("button", { class: "primary wide", onclick: async () => {
          const n = leftOut(items);
          if (only && (n || !only.on)) {
            toast(only.on ? "Turn on AM, PM or EW first" : "Tick the dog, or Cancel");
            return;
          }
          if (n) {
            const go2 = await choose(`${n} ticked row${n === 1 ? "" : "s"} will not be kept`, [
              { label: "Go back", value: "back", sub: "Turn on AM, PM or EW, or untick it" },
              { label: "Save without them", value: "save", sub: "No AM, PM or EW on, or the dog is on another row", warn: true }
            ]);
            if (go2 !== "save") return;
          }
          if (!day) {
            const d = await choose("Which day is this list for?", days.map((x) => ({ label: dayName(x), value: x })));
            if (!d) return;
            setDay(d);
            if (savedFor(d).length) {
              toast(`A list is already saved for ${md(d)}. Its rows are added: check, then Save.`);
              return;
            }
          }
          finish({ items, day });
        } }, "Save")
      );
      if (only) fill();
      else setDay(day);
      document.body.append(sheet);
    });
  }
  function openPps(app) {
    if (!app.pps) pushLayer("pps");
    app.pps = { half: halfAt(stamp(app.now())) };
    app.render();
    window.scrollTo(0, 0);
  }
  function closePps2(app) {
    if (!popLayer("pps")) {
      app.pps = null;
      app.render();
    }
  }
  var cut = (t, max = 24) => t.length > max ? `${t.slice(0, max - 1).trimEnd()}\u2026` : t;
  function rowEl(app, row, half, o) {
    const w = app.world;
    const first = row.dogs[0];
    const v = w.visits.get(first);
    const run = (v && !v.homeAt ? v.run : void 0) ?? row.run;
    const chip = (t, cls = "") => h("span", { class: `pchip${cls ? ` ${cls}` : ""}` }, t);
    const cards = [...row.dogs.map((d) => w.dogs.get(d)?.card), run ? w.runMarks.get(run) : void 0];
    const foes = [...new Set(row.dogs.flatMap((d) => enemiesOf(w, d)))].filter((f) => !row.dogs.includes(f));
    const office = row.dogs.flatMap((d) => (w.dogs.get(d)?.office ?? []).map((o2) => `${o2.year} card: ${o2.text}`));
    const notes4 = [...new Set(row.dogs.flatMap((d) => [w.dogs.get(d)?.always, w.visits.get(d)?.today]).filter((t) => !!t))];
    const chips = [
      cards.includes("red") ? chip(app.setup.words?.red ?? "RED CARD", "red") : cards.includes("yellow") ? chip(app.setup.words?.yellow ?? "Yellow card", "yellow") : null,
      half === "ew" && row.mh ? chip("Manager Handle", "red") : null,
      row.note ? chip(NOTE, "note") : null,
      foes.length ? chip(`keep from ${foes.map((f) => nameOf(app, f)).join(", ")}`, "yellow") : null,
      half !== "ew" && row.leave ? chip(`leaves ${short12(row.leave)}`) : null,
      half !== "ew" && row.arrive && !o.why ? chip(`arrives ${short12(row.arrive)}`) : null,
      ...notes4.map((t) => chip(cut(t), "note")),
      ...office.map((t) => chip(cut(t, 70), "note")),
      o.why ? chip(o.why) : null,
      o.flag ? chip(o.flag, "red") : null
    ].filter(Boolean);
    let hold, held = false, px = 0, py = 0;
    const stop = () => {
      if (hold !== void 0) {
        clearTimeout(hold);
        hold = void 0;
      }
    };
    return h(
      "button",
      {
        class: `pprow${o.why ? " grey" : ""}`,
        "data-dog": first,
        onpointerdown: (e) => {
          held = false;
          px = e.clientX;
          py = e.clientY;
          stop();
          hold = setTimeout(() => {
            held = true;
            hold = void 0;
            void editPps(app, row);
          }, 500);
        },
        onpointermove: (e) => {
          if (Math.abs(e.clientX - px) > 10 || Math.abs(e.clientY - py) > 10) stop();
        },
        onpointerup: stop,
        onpointercancel: stop,
        onpointerleave: stop,
        onclick: (e) => {
          if (held) {
            held = false;
            e.preventDefault();
            return;
          }
          void tap(app, row, half);
        }
      },
      h("span", { class: "faces" }, row.dogs.map((d) => {
        const dog = w.dogs.get(d);
        return dog ? faceEl(app, dog) : null;
      })),
      h("span", { class: "nm" }, together(app, row.dogs), chips.length ? h("span", { class: "chips" }, chips) : null),
      h("span", { class: "rn" }, run ?? "", o.right ? h("small", {}, o.right) : null)
    );
  }
  function viewPps(app) {
    const p = app.pps;
    const sw = (x) => h("button", { class: p.half === x ? "on" : "", onclick: () => {
      p.half = x;
      app.render();
    } }, x.toUpperCase());
    const top = h(
      "div",
      { class: "top" },
      h("button", { class: "back", onclick: () => closePps2(app) }, "Back"),
      h("b", {}, `PPS \xB7 ${p.half.toUpperCase()}`),
      h("span", { class: "seg" }, sw("am"), sw("pm"))
    );
    const b = app.board;
    if (!b) {
      return h(
        "div",
        { class: "ppsview" },
        top,
        h("p", { class: "hint" }, "No PPS list today."),
        h("button", { class: "primary wide", onclick: () => ppsPhoto(app) }, "PPS list photo")
      );
    }
    const a = arrange(b, p.half, app.world, app.now());
    const group = (title, rows) => rows.length ? [h("div", { class: "sect" }, title), ...rows] : [];
    const startedBy = (n) => n?.at ? `${n.mine ? "you " : ""}${clock(n.at)}` : n?.mine ? "you" : "";
    const doneText = (half, n) => `${half === "ew" ? "Extra walk" : half.toUpperCase()}${n?.mine ? " \xB7 you" : ""}`;
    return h(
      "div",
      { class: "ppsview" },
      top,
      h("p", { class: "pcount" }, `${a.counts.waiting} waiting \xB7 ${a.counts.started} started \xB7 ${a.done.length} done`),
      h("p", { class: "door" }, "Check the door first."),
      group("Manager Handle", a.mh.map((s5) => rowEl(app, s5.row, p.half, s5))),
      group("Waiting", a.waiting.map((s5) => rowEl(app, s5.row, p.half, s5))),
      group("In group play, no PPS", a.group.map((s5) => rowEl(app, s5.row, p.half, { ...s5, right: playYard(app, s5.row) }))),
      group("Started", a.started.map((s5) => rowEl(app, s5.row, p.half, { right: startedBy(s5.row.halves[p.half]) }))),
      group("Extra walks", a.walks.map((s5) => rowEl(app, s5.row, "ew", s5))),
      a.done.length || a.off ? h(
        "button",
        { class: `fold${p.open ? " on" : ""}`, onclick: () => {
          p.open = !p.open;
          app.render();
        } },
        `Done (${a.done.length})${a.off ? `, ${a.off} off` : ""}`,
        h("span", {}, p.open ? "\u25BE" : "\u203A")
      ) : null,
      p.open ? a.done.map((d) => rowEl(app, d.row, d.half, { right: doneText(d.half, d.row.halves[d.half]) })) : null,
      p.open ? a.offs.map((d) => rowEl(app, d.row, d.half, { right: `${d.half === "ew" ? "Extra walk" : d.half.toUpperCase()} \xB7 off` })) : null,
      h(
        "div",
        { class: "btns" },
        h("button", { onclick: () => addToList(app) }, "Add a pet"),
        h("button", { onclick: () => viewPhoto(app, { photo: b.photo, title: `PPS list, ${clock(b.at)}`, hint: `On it: ${b.rows.map((r) => together(app, r.dogs)).join(", ") || "no dogs saved from it"}.` }) }, "List photo"),
        h("button", { onclick: () => ppsPhoto(app) }, "New photo")
      ),
      h("p", { class: "hint" }, "Long-press a dog to change its AM, PM or walk. Tomorrow's list: New photo, then Tomorrow.")
    );
  }
  function playYard(app, row) {
    const d = row.dogs[0], v = app.world.visits.get(d);
    if (v?.pulled) return "pulled";
    const yard = v?.yard ?? groupOf(app, d)?.yard;
    return yard ? yardName(app.setup, yard) : "";
  }
  async function tap(app, row, half) {
    const now = row.halves[half];
    if (!now) return;
    const first = row.dogs[0];
    const title = together(app, row.dogs);
    const c = (label3, value) => ({ label: label3, value });
    const open = c("Open the dog", "open");
    const items = half === "ew" ? now.step === "waiting" ? [c("I'm taking it", "take"), c("Someone did it", "did"), { label: "Off the list", value: "off", warn: true }, open] : [c("Back to waiting", "back"), open] : now.step === "waiting" ? [c("I'm starting it", "start"), c("Someone started it", "someone"), c("Done", "done"), c("Someone did it", "otherdone"), c("In group play today", "group"), { label: "Off the list", value: "off", warn: true }, open] : now.step === "group" ? [c("Pulled from group, needs a PPS", "pulled"), { label: "Off the list", value: "off", warn: true }, open] : now.step === "started" ? [c("Done", "done"), c("Back to waiting", "back"), { label: "Off the list", value: "off", warn: true }, open] : [c("Back to waiting", "back"), open];
    const got = await choose(title, items);
    if (!got) return;
    const mark2 = (hf, to) => ({ kind: "ppsmark", dog: first, half: hf, to });
    const voids = (n) => n.ids.map((of) => ({ kind: "void", of }));
    const did = async (msg, ...b) => app.undo(await app.act(...b), msg);
    switch (got) {
      case "open":
        app.openDog(first);
        return;
      case "group": {
        const back = row.dogs.filter((d) => app.world.visits.get(d)?.pulled).map((d) => ({ kind: "returned", dog: d }));
        await did(`${title}: in group play, no PPS`, ...toGroup(row), ...back);
        return;
      }
      case "pulled": {
        const out = row.dogs.filter((d) => {
          const v = app.world.visits.get(d);
          return v && !v.homeAt && !v.pulled;
        }).map((d) => ({ kind: "pulled", dog: d }));
        await did(`${title}: pulled, PPS waiting`, ...outOfGroup(row, half), ...out);
        return;
      }
      case "start":
        await startPps(app, first, row);
        return;
      case "someone":
        await did(`${title}: started`, mark2(half, "started"));
        return;
      case "done":
        if (now.step === "waiting") {
          const run = app.world.visits.get(first)?.run ?? row.run;
          const others = row.dogs.filter((d) => d !== first);
          await did(
            "PPS done. Mark the DTS.",
            { kind: "pps", what: "start", dog: first, ...others.length ? { with: others } : {}, ...run ? { run } : {} },
            { kind: "pps", what: "end", dog: first }
          );
        } else if (now.mine) await did("PPS done. Mark the DTS.", { kind: "pps", what: "end", dog: now.dog ?? first });
        else await did(`${title}: done`, mark2(half, "done"));
        return;
      case "otherdone":
        await did(`${title}: done`, mark2(half, "done"));
        return;
      case "back":
        if (now.mine) await did(half === "ew" ? "Taken off Extra walks" : "Taken off PPS I did", ...voids(now), mark2(half, "waiting"));
        else await did(`${title}: back to waiting`, mark2(half, "waiting"));
        return;
      case "off": {
        const out = ["am", "pm", "ew"].flatMap((k) => {
          const n = row.halves[k];
          return !n || n.step === "done" || n.step === "off" ? [] : [...n.mine ? voids(n) : [], mark2(k, "off")];
        });
        await did(`${title}: off the list`, ...out);
        return;
      }
      case "take":
        await did("Extra walk counted", { kind: "count", what: "extra", dog: first });
        return;
      case "did":
        await did(`${title}: walk done`, mark2("ew", "done"));
        return;
    }
  }

  // src/store.ts
  var req = (r) => new Promise((ok, no) => {
    r.onsuccess = () => ok(r.result);
    r.onerror = () => no(r.error);
  });
  var done2 = (tx) => new Promise((ok, no) => {
    tx.oncomplete = () => ok();
    tx.onerror = tx.onabort = () => no(tx.error);
  });
  async function openStore(name = "runboard") {
    const open = indexedDB.open(name, 1);
    open.onupgradeneeded = () => {
      const db2 = open.result;
      db2.createObjectStore("lines", { keyPath: "id" });
      db2.createObjectStore("kv");
      db2.createObjectStore("photos", { keyPath: "id" });
    };
    const db = await req(open);
    const st = (s5, mode = "readonly") => db.transaction(s5, mode).objectStore(s5);
    return {
      async add(line) {
        const tx = db.transaction("lines", "readwrite");
        tx.objectStore("lines").put(line);
        await done2(tx);
      },
      async all() {
        const ls = await req(st("lines").getAll());
        return ls.sort(inOrder);
      },
      async merge(lines) {
        const have = new Set(await req(st("lines").getAllKeys()));
        const tx = db.transaction("lines", "readwrite");
        let n = 0;
        for (const l of lines) if (!have.has(l.id)) {
          tx.objectStore("lines").put(l);
          have.add(l.id);
          n++;
        }
        await done2(tx);
        return n;
      },
      async getKv(k) {
        return await req(st("kv").get(k));
      },
      async setKv(k, v) {
        const tx = db.transaction("kv", "readwrite");
        tx.objectStore("kv").put(v, k);
        await done2(tx);
      },
      async putPhoto(id, full, thumb) {
        const tx = db.transaction("photos", "readwrite");
        tx.objectStore("photos").put({ id, full, thumb });
        await done2(tx);
      },
      async getPhoto(id, which) {
        const p = await req(st("photos").get(id));
        return p?.[which];
      },
      async photoIds() {
        return await req(st("photos").getAllKeys());
      },
      async dropPhotos(ids) {
        const tx = db.transaction("photos", "readwrite");
        for (const id of ids) tx.objectStore("photos").delete(id);
        await done2(tx);
      }
    };
  }

  // src/ui/care.ts
  function openCare(app) {
    if (!app.care) pushLayer("care");
    app.care = true;
    app.render();
  }
  function closeCare(app) {
    if (!popLayer("care")) {
      app.care = false;
      app.render();
    }
  }
  async function addCare(app) {
    const id = await pickDog(app, "Add a dog for a rub & brush", []);
    if (!id) return;
    if (careBoard(app.lines, app.world.day).some((r) => r.dog === id)) {
      toast(`${nameOf(app, id)} is on this list already`);
      return;
    }
    app.undo(await app.act({ kind: "care", dog: id, what: "add" }), `${nameOf(app, id)} added for a rub & brush`);
  }
  async function tapCare(app, row) {
    const who = nameOf(app, row.dog);
    if (!row.done) {
      const pick2 = await choose(who, [
        { label: "Rub & brush done", value: "done" },
        { label: "Take off the list", value: "off" },
        { label: `Open ${who}`, value: "open" }
      ]);
      if (pick2 === "done") app.undo(await app.act({ kind: "care", dog: row.dog, what: "done" }), `${who}: rub & brush done`);
      else if (pick2 === "off") app.undo(await app.act({ kind: "void", of: row.addId }), `${who} off the list`);
      else if (pick2 === "open") app.openDog(row.dog);
      return;
    }
    const pick = await choose(who, [
      { label: "Back to due", value: "due" },
      { label: `Open ${who}`, value: "open" }
    ]);
    if (pick === "due") app.undo(await app.act({ kind: "void", of: row.doneId }), `${who} back to due`);
    else if (pick === "open") app.openDog(row.dog);
  }
  function careRow(app, row) {
    const dog = app.world.dogs.get(row.dog);
    return h(
      "button",
      { class: `pprow${row.done ? " grey" : ""}`, "data-dog": row.dog, onclick: () => void tapCare(app, row) },
      h("span", { class: "faces" }, dog ? faceEl(app, dog) : null),
      h("span", { class: "nm" }, nameOf(app, row.dog)),
      h("span", { class: "rn" }, row.done ? "\u2713" : "")
    );
  }
  function viewCare(app) {
    const board = careBoard(app.lines, app.world.day);
    const due = board.filter((r) => !r.done), done3 = board.filter((r) => r.done);
    return h(
      "div",
      { class: "ppsview careview" },
      h("div", { class: "top" }, h("button", { class: "back", onclick: () => closeCare(app) }, "Back"), h("b", {}, "Belly rubs & brushing")),
      h("p", { class: "hint" }, "Tap a dog to mark its rub & brush done, or to take it off."),
      due.length ? h("div", { class: "sect" }, "To do") : null,
      ...due.map((r) => careRow(app, r)),
      board.length ? null : h("p", { class: "hint" }, "Nobody on the list yet. Add a dog below."),
      done3.length ? h("div", { class: "sect" }, `Done (${done3.length})`) : null,
      ...done3.map((r) => careRow(app, r)),
      h("button", { class: "wide addcare", onclick: () => void addCare(app) }, "Add a dog")
    );
  }
  function careLine(app) {
    const board = careBoard(app.lines, app.world.day);
    if (!board.length) return "Belly rubs & brushing";
    const due = board.filter((r) => !r.done).length, done3 = board.length - due;
    return `Belly rubs & brushing: ${due} to do${done3 ? ` \xB7 ${done3} done` : ""}`;
  }

  // src/ui/board.ts
  var hm2 = (app) => stamp(app.now()).slice(11, 16);
  var s = (n) => n === 1 ? "" : "s";
  var BATCH = "boardBatch";
  var saveBatch = (app, items) => app.store.setKv(BATCH, { items, day: app.world.day, at: stamp(app.now()) });
  async function loadBatch(app) {
    const saved = await app.store.getKv(BATCH);
    return saved?.items?.length ? { items: reviveBatch(saved.items, app.world), day: saved.day } : null;
  }
  var clearBatch = (app) => app.store.setKv(BATCH, void 0);
  async function boardPhoto(app) {
    const saved = await loadBatch(app);
    if (saved?.items.length) {
      const old = saved.day && saved.day !== app.world.day ? ` \u2014 saved ${saved.day}, not today` : "";
      const pick = await choose("Boarding list", [
        { label: `Pick up the saved list (${saved.items.length} dog${s(saved.items.length)})${old}`, value: "resume" },
        { label: "Start a new list", value: "new" },
        { label: "Throw the saved list away", value: "drop", warn: true }
      ]);
      if (!pick) return;
      if (pick === "drop") {
        await clearBatch(app);
        toast("Saved list thrown away.");
        return;
      }
      if (pick === "resume") {
        if (await check4(app, void 0, saved.items, ["Picked up from a saved list. The sheets are gone, so check each name."])) {
          await place(app, saved.items);
          await clearBatch(app);
        }
        return;
      }
    }
    const photos = await cameraSheets("Boarding list", 3840);
    if (!photos.length) return;
    const b = busy("Reading the boarding list...");
    const boards = [];
    let totals = null, whole = false, more = false, failed = 0;
    try {
      for (let k = 0; k < photos.length; k++) {
        const sx = photos.length > 1 ? ` (sheet ${k + 1} of ${photos.length})` : "";
        b.say(`Reading the boarding list...${sx}`);
        const got2 = await Promise.race([readBoardPhoto(photos[k], regulars(app.world), app.world.sides, (i, n) => b.say(`Reading the boarding list...${sx} (${i} of ${n})`), b.stopped), b.stop]);
        if (got2 === "stop") {
          b.done();
          return;
        }
        if (!got2) {
          failed++;
          continue;
        }
        boards.push(got2.board);
        totals ??= got2.totals;
        whole = whole || got2.whole;
        more = more || got2.more;
      }
    } catch {
      b.done();
      toast("The reader isn't ready on this phone yet. Try again with signal.", { red: true });
      return;
    }
    b.done();
    if (!boards.length) {
      toast("Couldn't find the boarding list in that photo. Get the whole table in, flat and close.", { red: true });
      return;
    }
    const board = mergeBoards(boards);
    const got = { board, totals, whole, more };
    const items = placeItems(board, app.world, hm2(app));
    await saveBatch(app, items);
    if (!await check4(app, photos[0], items, notes2(app, got, items, failed))) return;
    await place(app, items);
    await clearBatch(app);
  }
  async function place(app, items) {
    const fresh = items.filter((it, i) => it.on && !it.dog && !items.slice(0, i).some((o) => o.on && !o.dog && o.name === it.name && o.letter === it.letter));
    const did = fresh.length ? await app.act(...fresh.map((it) => ({ kind: "dog", name: it.name, letter: it.letter }))) : [];
    fresh.forEach((it, i) => {
      it.dog = did[i].id;
    });
    const bodies = placeBodies(items, app.world);
    if (bodies.length) did.push(...await app.act(...bodies));
    const n = new Set(items.filter((it) => it.on && it.dog).map((it) => it.dog)).size;
    if (did.length) app.undo(did, `${n} dog${s(n)} placed${fresh.length ? `, ${fresh.length} new` : ""}`);
    else toast(`Nothing to change: ${n} dog${s(n)} already placed`);
  }
  function notes2(app, got, items, failed = 0) {
    const { board, totals, whole, more } = got, c = boardCount(board, totals, whole), out = [];
    if (failed) out.push(`${failed} sheet${s(failed)} could not be read. Take ${failed === 1 ? "it" : "them"} again.`);
    if (board.unread) out.push(`${board.unread} row${s(board.unread)} could not be read. Add ${board.unread === 1 ? "it" : "them"} with Add a dog.`);
    if (more) out.push("The bottom of a page was cut off or blurred. Check the last dogs on it.");
    if (c && c.list !== c.read) out.push(c.whole ? `The list says ${c.list} here. ${c.read} read.` : `The list says ${c.list} here, read ${c.read} so far. Take the other page too.`);
    if (board.cats) out.push(`${board.cats} cat${s(board.cats)} left out.`);
    if (c && c.list === c.read) {
      const on = new Set(items.flatMap((it) => [it.dog, ...it.choices]));
      const off = [...app.world.visits.values()].filter((v) => !v.homeAt && v.stay === "boarder" && !on.has(v.dog)).map((v) => nameOf(app, v.dog));
      if (off.length) out.push(`Boarding on the phone, not on this list: ${off.join(", ")}.`);
    }
    return out;
  }
  function check4(app, photo, items, hints) {
    return new Promise((resolve) => {
      const peek = photo ? sheetPeek(photo) : null;
      const finish = (v) => {
        peek?.revoke();
        sheet.remove();
        resolve(v);
      };
      const list = h("div", { class: "rlist" }), tally = h("p", { class: "hint tally" }), go2 = h("button", { class: "primary wide", onclick: async () => {
        if (await okRuns()) finish(true);
      } });
      const known = (it) => !!it.dog || !!it.letter && !it.choices.length;
      const okRuns = async () => {
        const v = (it) => it.dog ? app.world.visits.get(it.dog) : void 0;
        const off = items.filter((it) => it.on && known(it) && it.run && noDogs(app, it.run) && !(v(it)?.run === it.run && !v(it)?.homeAt));
        if (!off.length) return true;
        return await choose(
          "Not for dogs",
          [{ label: "Check the list", value: "no" }, { label: `Place ${off.length === 1 ? "it" : "them"} anyway`, value: "yes", warn: true }],
          { head: h("div", {}, off.map((it) => h("div", { class: "foe-line" }, `${it.dog ? nameOf(app, it.dog) : `${it.name} ${it.letter}`} in ${it.run}. ${noDogs(app, it.run)}`))) }
        ) === "yes";
      };
      const be = (it, id) => {
        isDog(it, id, app.world);
        it.choices = [id];
        it.sure = true;
        it.on = isIn2(it, hm2(app));
        delete it.heard;
        fill();
      };
      const fix = async (it) => {
        const f = await form("Name on the list", [
          { key: "name", label: "Dog name", value: it.name },
          { key: "letter", label: "First letter of the family name", max: 1, upper: true, hint: "Only the letter. Never the whole name.", value: it.letter }
        ], "OK");
        if (!f?.name || !f.letter) return;
        const name = f.name.replace(/\s+/g, " "), letter = f.letter.toUpperCase();
        const like = regulars(app.world).filter((d) => d.name.toLowerCase() === name.toLowerCase() && d.letter === letter).map((d) => d.id);
        Object.assign(it, { name: name[0].toUpperCase() + name.slice(1), letter });
        if (like.length === 1) {
          be(it, like[0]);
          return;
        }
        delete it.dog;
        it.choices = like.length ? like : archivedLike(app.world, name, letter);
        it.sure = !it.choices.length;
        it.on = it.sure && isIn2(it, hm2(app));
        fill();
      };
      const archived = (it) => it.choices.length > 0 && it.choices.every((c) => app.world.dogs.get(c)?.archived);
      const which = async (it) => {
        if (archived(it)) {
          const a = await askArchived(app, it.name, it.letter);
          const id2 = a === "new" ? await newDog(app, { name: it.name, letter: it.letter }, true) : a;
          if (id2) be(it, id2);
          return;
        }
        const d = await choose(`Which ${it.name} ${it.letter}?`, it.choices.map((c) => ({ label: nameOf(app, c), value: c, sub: app.world.dogs.get(c)?.tell })), { extra: [{ label: "+ New dog", value: "#new" }] });
        const id = d === "#new" ? await newDog(app, { name: it.name, letter: it.letter }) : d;
        if (id) be(it, id);
      };
      const who = (it) => {
        if (it.dog) return [h("span", { class: "pname" }, nameOf(app, it.dog))];
        if (it.choices.length) return [h("button", { class: "pfix", onclick: () => which(it) }, archived(it) ? `In the archive? ${it.name} ${it.letter}` : `Which ${it.name} ${it.letter}?`)];
        return [h("span", { class: "pname" }, `${it.name} ${it.letter}`), h("button", { class: "pfix", onclick: () => fix(it) }, it.sure && it.letter ? "New. Fix name" : "Check the name")];
      };
      const lines = (it) => {
        const there = it.run ? [...app.world.visits.values()].filter((v) => v.run === it.run && !v.homeAt && v.dog !== it.dog && !items.some((o) => o.on && o.dog === v.dog && o.run !== it.run)).map((v) => nameOf(app, v.dog)) : [];
        return [
          it.arrive && !it.here ? `Arriving ${short12(it.arrive)}. Tick it once it is here.` : !it.here && "Not checked in yet. Tick it once it is here.",
          it.leave ? `Leaving ${short12(it.leave)}${it.leave <= hm2(app) ? ". Tick it if it is still here." : ""}` : it.leaving && "Leaving today, time not read. Tick it if it is still here.",
          it.went && "Gone home today on this phone. Tick it only if it is back.",
          it.heard && `The list says ${it.heard}`,
          it.other,
          it.split && "The run was hard to read. Check it.",
          !it.run && it.here && "No run read.",
          it.run && noDogs(app, it.run) && `${it.run} is not for dogs. ${noDogs(app, it.run)}`,
          there.length > 0 && `The phone has ${there.join(", ")} in ${it.run}`
        ];
      };
      const row = (it) => {
        const box = h("input", { type: "checkbox", "aria-label": "Place this dog", disabled: !known(it) });
        box.checked = it.on && known(it);
        box.addEventListener("change", () => {
          it.on = box.checked;
          count2();
        });
        const tog = (k, text) => h("button", { class: `tog${it[k] ? " on" : ""}`, "aria-pressed": it[k] ? "true" : "false", onclick: () => {
          it[k] = !it[k];
          fill();
        } }, text);
        return h(
          "div",
          { class: "prow" },
          h("label", { class: "ptop" }, box, h("span", { class: "pnames" }, who(it))),
          h(
            "div",
            { class: "ptogs" },
            h("button", { class: "prun", onclick: async () => {
              const r = await pickRun(app, "Run on the list", it.run);
              if (r) {
                it.run = r;
                delete it.other;
                delete it.split;
                fill();
              }
            } }, it.run ?? "Run"),
            tog("group", "Group play"),
            tog("mh", "MH")
          ),
          lines(it).map((t) => t ? h("small", {}, t) : null)
        );
      };
      const count2 = () => {
        const n = items.filter((it) => it.on && known(it)).length;
        go2.textContent = `Place ${n} dog${s(n)}`;
        go2.disabled = !n;
        const matched = items.filter((it) => it.dog).length, fresh = items.filter((it) => known(it) && !it.dog).length;
        tally.textContent = `Read ${items.length}: ${matched} known${fresh ? `, ${fresh} new` : ""}.`;
      };
      const fill = () => {
        list.replaceChildren(...items.map(row), items.length ? "" : h("p", { class: "empty" }, "No dogs read."));
        count2();
      };
      const add = h("button", { class: "wide", onclick: async () => {
        const id = await pickDog(app, "Add a boarding dog", []);
        if (!id) return;
        const d = app.world.dogs.get(id), v = app.world.visits.get(id);
        if (items.some((it) => it.dog === id)) {
          toast(`${nameOf(app, id)} is in the list already`);
          return;
        }
        items.push({ name: d.name, letter: d.letter, dog: id, choices: [id], sure: true, here: true, on: true, mh: false, group: !!v && !v.homeAt && v.stay === "boarder" && v.group, ...v && !v.homeAt && v.run ? { run: v.run } : {} });
        fill();
      } }, "Add a dog");
      const sheet = h(
        "div",
        { class: "sheet pick ppscheck boardcheck" },
        h("div", { class: "top" }, h("button", { class: "back", "data-cancel": "", onclick: () => finish(false) }, "Cancel"), h("b", {}, "Boarding list")),
        h("p", { class: "hint" }, "Check each name and run against the paper. Of the warnings only Manager Handle is read."),
        peek ? peek.node : "",
        tally,
        hints.map((t) => h("p", { class: "hint pnote" }, t)),
        list,
        add,
        go2,
        h("button", { class: "back wide", onclick: async () => {
          await clearBatch(app);
          toast("Saved list thrown away.");
          finish(false);
        } }, "Throw this saved list away")
      );
      fill();
      document.body.append(sheet);
    });
  }

  // src/ui/daycare.ts
  var s2 = (n) => n === 1 ? "" : "s";
  async function dayPhoto(app) {
    const photo = await camera("Daycare intake", void 0, 3840);
    if (!photo) return;
    const b = busy("Reading the daycare sheet...");
    let got;
    try {
      got = await Promise.race([readDayPhoto(photo, (i, of) => b.say(`Reading the daycare sheet... (${i} of ${of})`), b.stopped), b.stop]);
    } catch {
      b.done();
      toast("The reader isn't ready on this phone yet. Try again with signal.", { red: true });
      return;
    }
    b.done();
    if (got === "stop") return;
    if (!got) {
      toast("Couldn't find the daycare sheet in that photo. Get the whole page in, flat and close.", { red: true });
      return;
    }
    const items = dayItems(got.tables, app.world, app.setup.yards), yards2 = got.tables.map((t) => app.world.mode === "both" ? yardEither(t, app.setup.yards) : yardFor(t, yardsToday(app)));
    const left = /* @__PURE__ */ new Map();
    if (!await check5(app, photo, got, items, yards2, left)) return;
    const bodies = dayBodies(items, got.tables, yards2, app.world, [...left.values()]), n = bodies.filter((x) => x.kind === "in").length, gone = bodies.filter((x) => x.kind === "home").length;
    if (bodies.length) app.undo(await app.act(...bodies), [n && `${n} dog${s2(n)} checked in`, gone && `${gone} gone home`].filter(Boolean).join(", "));
  }
  function notes3({ tables, gap }) {
    const out = [], covered = tables.reduce((n, t) => n + t.covered.length, 0), cut2 = tables.filter((t) => t.cut).map((t) => t.title);
    if (gap) out.push("Part of the sheet could not be read. Check that every table is here, or take it again, flat and close.");
    if (cut2.length) out.push(`The last row in the photo is in use: ${cut2.join(", ")}. Check no dog is cut off.`);
    if (covered) out.push(`${covered} name${s2(covered)} covered in marker left out: gone home.`);
    return out;
  }
  function check5(app, photo, sheetRead, items, yards2, left) {
    return new Promise((resolve) => {
      const { tables, pics } = sheetRead;
      const peek = sheetPeek(photo);
      const finish = (v) => {
        peek.revoke();
        sheet.remove();
        resolve(v);
      };
      const list = h("div", {}), open = h("p", { class: "hint pnote" }), tally = h("p", { class: "hint tally" }), go2 = h("button", { class: "primary wide", onclick: () => finish(true) });
      const coveredCount = tables.reduce((n, t) => n + t.covered.length, 0);
      const opened = /* @__PURE__ */ new Set();
      const read = (it) => `${it.name}${it.letter ? ` ${it.letter}` : ""}`;
      const pic = (it) => {
        const src = pics[it.table].get(it.at);
        return src ? h("img", { class: "daypic", src, alt: "This row of the sheet" }) : null;
      };
      const who = async (it) => {
        const any = () => pickDog(app, "Who is it?", [], { head: pic(it) ?? void 0, ...it.name ? { prefill: () => ({ name: it.name, letter: it.letter }) } : {} });
        const like = it.choices;
        let id = null;
        if (like.length) {
          const got = await choose(
            `Which ${read(it)}?`,
            like.map((d) => ({ label: nameOf(app, d), value: d, sub: oldText(app, d), pic: faceEl(app, app.world.dogs.get(d), "mid") })),
            { head: pic(it) ?? void 0, extra: [{ label: "Another dog", value: "#any" }] }
          );
          id = got === "#any" ? await any() : got;
        } else id = await any();
        if (!id) return;
        if (items.some((o) => o !== it && o.dog === id) || [...left.values()].includes(id)) {
          toast(`${nameOf(app, id)} is on this list already`);
          return;
        }
        isWho(it, id, app.world);
        fill();
      };
      const row = (it) => {
        const box = h("input", { type: "checkbox", "aria-label": "Check this dog in", disabled: !it.dog });
        box.checked = it.on;
        box.addEventListener("change", () => {
          it.on = box.checked;
          count2();
        });
        const guess = it.bare || it.before || it.heard, ask = h("button", { class: "pfix", onclick: () => who(it) }, it.dog ? "Change" : it.choices.length ? `Which ${read(it)}?` : "Who is it?");
        const half = h("button", { class: `tog${it.half ? " on" : ""}`, "aria-label": "Half day", "aria-pressed": it.half ? "true" : "false", onclick: () => {
          it.half = !it.half;
          fill();
        } }, "\xBD");
        const noted = !!tables[it.table].rows.find((r) => r.at === it.at)?.half;
        const says = [
          it.half && (noted ? "Half day: 1/2 is written by it." : "Half day."),
          it.went && "Gone home today on this phone. Tick it only if it is back.",
          it.by && `Highlighted under ${it.by}.`,
          it.heard && `Read as ${it.heard}.`,
          it.trial && "Eval is printed by it, so it may be a new dog.",
          !it.dog && !it.choices.length && (!it.name ? "The name could not be read." : it.other ? `Read as ${read(it)}. The one on this phone is elsewhere on the sheet.` : `Read as ${read(it)}. Not a dog on this phone.`)
        ];
        const how = it.before ? "Last in this yard, of those with this name" : it.bare ? "No letter on the sheet" : "";
        return h(
          "div",
          { class: "prow" },
          h("label", { class: "ptop" }, box, it.dog ? h("span", { class: "pname" }, nameOf(app, it.dog), how ? h("small", {}, how) : null) : null, !it.dog || guess ? ask : null, half),
          noted || !it.sure || it.heard || !it.dog && !it.choices.length ? pic(it) : null,
          says.map((t) => t ? h("small", {}, t) : null)
        );
      };
      const covered = (c) => {
        const key = `${c.table}:${c.at}`, dog = left.get(key);
        const ask = async () => {
          const like = whoLeft(tables, c.table, c.at, items, app.world, app.setup.yards).filter((x) => x.dog === dog || ![...left.values()].includes(x.dog));
          const got = await choose(
            "Who went home?",
            like.map((x) => ({ label: nameOf(app, x.dog), value: x.dog, sub: x.fits ? "Fits A to Z" : "", pic: faceEl(app, app.world.dogs.get(x.dog), "mid") })),
            { head: pic(c) ?? void 0, extra: [{ label: "Don't know", value: "#none" }] }
          );
          if (!got) return;
          if (got === "#none") left.delete(key);
          else left.set(key, got);
          fill();
        };
        return h(
          "div",
          { class: "prow" },
          h("div", { class: "ptop" }, dog ? h("span", { class: "pname" }, nameOf(app, dog), h("small", {}, "Gone home")) : null, h("button", { class: "pfix", onclick: ask }, dog ? "Change" : "Who went home?")),
          pic(c),
          dog ? null : h("small", {}, "Covered in marker. Leave it if you are not sure.")
        );
      };
      const table = (k) => {
        const mine = items.filter((it) => it.table === k), lit = mine.filter((it) => it.lit && !it.also && !it.inNow), rest = mine.filter((it) => !it.lit && !it.also && !it.inNow);
        const here = mine.filter((it) => it.inNow), also = mine.filter((it) => it.also), t = tables[k];
        const pick = async () => {
          const y = await choose(`Yard for ${t.title}`, yardsToday(app).map((y2) => ({ label: y2.name, value: y2.id, sub: y2.desc })), { extra: [{ label: "No yard", value: "#none" }] });
          if (y) {
            yards2[k] = y === "#none" ? void 0 : y;
            fill();
          }
        };
        const names2 = (xs) => xs.map((it) => it.dog ? nameOf(app, it.dog) : read(it)).filter(Boolean).join(", ");
        const more = rest.length ? h("details", { class: "dayrest", open: opened.has(k) }, h("summary", {}, `Not highlighted (${rest.length}): ${names2(rest)}`), h("div", { class: "rlist" }, rest.map(row))) : null;
        more?.addEventListener("toggle", () => {
          if (more.open) opened.add(k);
          else opened.delete(k);
        });
        return [
          h("div", { class: "dhead" }, h("span", {}, t.title), t.kind === "private" ? h("small", {}, "Not in group play") : h("button", { onclick: pick }, yards2[k] ? yardName(app.setup, yards2[k]) : "Pick the yard")),
          h("div", { class: "rlist" }, lit.map(row), coveredOpen(tables, items, app.world, app.setup.yards).filter((c) => c.table === k).map(covered)),
          here.length ? h("p", { class: "hint" }, `In already: ${names2(here)}`) : null,
          also.length ? h("p", { class: "hint" }, `Under another table too: ${also.map((it) => `${names2([it])} (${it.also})`).join(", ")}`) : null,
          more
        ];
      };
      const count2 = () => {
        const n = items.filter((it) => it.on && it.dog).length, unnamed = items.filter((it) => it.lit && !it.dog).length, gone = left.size;
        go2.textContent = n || !gone ? `Check in ${n} dog${s2(n)}${gone ? `, ${gone} gone home` : ""}` : `Save ${gone} gone home`;
        go2.disabled = !n && !gone;
        open.textContent = unnamed ? `${unnamed} highlighted still to name. They stay out until you do.` : "";
        const sum = daySummary(items, coveredCount);
        tally.textContent = `Read ${sum.read}: ${sum.matched} known${sum.toName ? `, ${sum.toName} to name` : ""}${sum.other ? `, ${sum.other} not placed` : ""}${sum.covered ? `, ${sum.covered} covered` : ""}.`;
      };
      const fill = () => {
        list.replaceChildren(...tables.flatMap((_, k) => table(k)).filter((e) => !!e));
        count2();
      };
      const sheet = h(
        "div",
        { class: "sheet pick daycheck" },
        h("div", { class: "top" }, h("button", { class: "back", "data-cancel": "", onclick: () => finish(false) }, "Cancel"), h("b", {}, "Daycare intake")),
        h("p", { class: "hint" }, "Highlighted dogs are ticked. Check them against the sheet. Tap \xBD if a half day was missed."),
        peek.node,
        tally,
        notes3(sheetRead).map((t) => h("p", { class: "hint pnote" }, t)),
        list,
        open,
        go2
      );
      fill();
      document.body.append(sheet);
    });
  }

  // src/ui/today.ts
  function viewToday(app, looked2) {
    if (app.pps) return viewPps(app);
    if (app.care) return viewCare(app);
    const w = app.world;
    if (!app.lines.length) {
      return h(
        "div",
        { class: "first" },
        h("button", { class: "primary wide", onclick: async () => {
          const f = await pickFile(".jsonl,.txt,.json");
          if (f) toast(await app.restore(await f.text()));
        } }, "Restore from a day file"),
        h("p", { class: "hint" }, "Nothing is stored in this app yet. If you had dogs here before, restore your newest day file from Downloads."),
        h("button", { class: "wide", onclick: () => app.go("data") }, "Load the setup file"),
        h("button", { class: "wide", onclick: () => intake(app) }, "Start fresh: + Intake")
      );
    }
    const { es, clashes, foes } = clashSets(app);
    const here = [...w.visits.values()].filter((v) => !v.homeAt).map((v) => v.dog).sort((a, b) => (looked2.get(b) ?? 0) - (looked2.get(a) ?? 0) || names(app, [a]).localeCompare(names(app, [b])));
    const gone = [...w.visits.values()].filter((v) => v.homeAt).map((v) => v.dog);
    const exp = app.expected.filter((id) => !w.visits.has(id));
    const redPairs = new Set(es.sameYard.map((c) => `${c.a}|${c.b}`));
    const banners = h(
      "div",
      { class: "banners" },
      es.sameYard.map((c) => h(
        "button",
        { class: "banner red", onclick: () => app.openDog(c.a) },
        `ENEMIES, ${yardName(app.setup, c.yard).toUpperCase()}: ${names(app, [c.a, c.b])}`,
        h("small", {}, "Both set for the same yard")
      )),
      es.inBoth.filter(([a, b]) => !redPairs.has(`${a}|${b}`)).map(([a, b]) => h(
        "button",
        { class: "banner amber", onclick: () => app.openDog(a) },
        `Enemies both in: ${names(app, [a, b])}`
      ))
    );
    const list = h("div", { class: "list" });
    const fill = () => {
      const q = app.query.trim();
      if (q) {
        const hits = findDogs(w, q);
        list.replaceChildren(...hits.map((id) => dogRow(app, id, clashes, foes)), hits.length ? "" : h("p", { class: "empty" }, "No dog by that name yet. + Intake adds one."));
        return;
      }
      list.replaceChildren(
        ...here.map((id) => dogRow(app, id, clashes, foes)),
        here.length ? "" : h("p", { class: "empty" }, "No dogs in yet."),
        exp.length ? h("div", { class: "sect" }, "Expected, not in") : "",
        ...exp.map((id) => dogRow(app, id, clashes, foes)),
        gone.length ? h("div", { class: "sect" }, "Gone home") : "",
        ...gone.map((id) => dogRow(app, id, clashes, foes))
      );
    };
    fill();
    const mode = (m) => h("button", { class: w.mode === m ? "on" : "", onclick: () => {
      if (w.mode !== m) app.act({ kind: "daymode", mode: m });
    } }, MODE_NAME[m]);
    const noSetup = !app.setup.yards.length;
    return h(
      "div",
      {},
      h("div", { class: "bar" }, h("span", { class: "seg" }, mode("outside"), mode("both"), mode("inside")), h("span", { class: "count" }, `${here.length} here`)),
      noSetup ? h("p", { class: "hint" }, "No setup file loaded: yards and times are not set. Data > Load setup.") : "",
      yardsToday(app).length || noSetup ? "" : h("p", { class: "hint" }, "No yards for this kind of day in the setup."),
      banners,
      // Today's PPS list in one line; it opens the PPS screen. Before the list photo, it takes it.
      app.board ? h("button", { class: "ppsbar", onclick: () => openPps(app) }, ppsLine(arrange(app.board, halfAt(stamp(app.now())), w, app.now()))) : h("button", { class: "ppsbar", onclick: () => ppsPhoto(app) }, "PPS list photo"),
      app.nextPps ? h("button", { class: "ppsbar", onclick: () => nextList(app) }, `Tomorrow's PPS list: ${rowCount(app.nextPps.rows.length)}`) : null,
      h("button", { class: "ppsbar carebar", onclick: () => openCare(app) }, careLine(app)),
      h(
        "div",
        { class: "bar" },
        h("input", { type: "search", placeholder: "Type a name or a run", value: app.query, autocomplete: "off", oninput: (e) => {
          app.query = e.target.value;
          fill();
        } }),
        h("button", { class: "primary", onclick: () => intake(app) }, "+ Intake")
      ),
      h(
        "div",
        { class: "rosters" },
        app.rosters.map((r) => h("button", { onclick: () => viewRoster(app, r) }, `${yardName(app.setup, r.yard)} roster`)),
        h("button", { onclick: () => dayPhoto(app) }, "Daycare intake photo"),
        h("button", { onclick: () => boardPhoto(app) }, "Boarding list photo"),
        h("button", { onclick: () => rosterPhoto(app) }, "+ Yard roster photo"),
        pastRosters(app.lines, app.world.day, app.rosterDays).length ? h("button", { onclick: () => pickPast(app) }, "Past rosters") : null
      ),
      list
    );
  }

  // src/ui/floors.ts
  var SVG = "http://www.w3.org/2000/svg";
  var s3 = (tag, attrs, ...kids) => {
    const el = document.createElementNS(SVG, tag);
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
    el.append(...kids);
    return el;
  };
  var scrolled = /* @__PURE__ */ new Map();
  var setView = (app, p) => {
    Object.assign(app.runsView, p);
    app.store.setKv("runsView", { ...app.runsView });
    app.render();
  };
  function roomCounts(app, r) {
    if (r.yard) {
      const n2 = yardDogs(app.world, r.yard).length;
      return n2 ? [`${n2} set here`] : [];
    }
    const { pps: pps3, listed } = seen(app), mine = (run) => r.sides.some((sd) => onSide(run, sd));
    const n = wardDogs(app.world, r.sides).length, due = [...listed].filter(([run]) => mine(run)).reduce((k, [, ds]) => k + ds.length, 0);
    const left = [...pps3].filter(([run]) => mine(run)).flatMap(([, ps]) => ps).filter(ppsLeft).length;
    return [n ? `${n} dog${n > 1 ? "s" : ""}` : "", due ? `${due} to place` : "", left ? `PPS ${left}` : ""].filter(Boolean);
  }
  function viewFloor(app, f) {
    const rows = blockRows(f), whole = app.runsView.whole || !rows.length;
    return h(
      "div",
      {},
      whole ? drawFloor(app, f) : h("div", { class: "wardmap" }, rows.map((cols) => h("div", { class: "trow" }, cols.map((col) => h("div", { class: "tcol" }, col.map((r) => {
        const say = roomCounts(app, r);
        return h(
          "button",
          { class: ["wtile", r.sides ? "ward" : "yard", say.length ? "full" : ""].join(" "), "data-room": r.label.replace(/\n/g, " "), onclick: () => enter(app, r.sides ? { ward: r, floor: f.id } : { yard: r.yard, floor: f.id }) },
          h("b", {}, r.label.replace(/\n/g, " ")),
          say.map((t) => h("small", { class: t.startsWith("PPS") ? "pps" : "" }, t))
        );
      })))))),
      f.rooms.some((r) => r.sides) ? h("button", { class: "wide", onclick: () => boardPhoto(app) }, "Fill runs: boarding list photo") : "",
      rows.length ? h("button", { class: "back", onclick: () => setView(app, { whole: !whole }) }, whole ? "Big tiles" : "Whole floor") : ""
    );
  }
  function drawFloor(app, f) {
    const b = floorBounds(f);
    const screenW = Math.min(window.innerWidth, 900) - 22;
    const k = floorScale(f, screenW);
    const svg = s3("svg", { viewBox: `${b.x} ${b.y} ${b.w} ${b.h}`, width: Math.round(b.w * k), height: Math.round(b.h * k), class: "floor", role: "img", "aria-label": f.name });
    for (const r of f.rooms) {
      const n = r.sides ? wardDogs(app.world, r.sides).length : r.yard ? yardDogs(app.world, r.yard).length : 0;
      const kind = r.sides ? "ward" : r.yard ? "yard" : "";
      const g = s3("g", { class: ["room", kind, n ? "full" : ""].filter(Boolean).join(" "), "data-room": r.label.replace(/\n/g, " ") });
      const count2 = !n ? [] : r.sides ? [`${n} dog${n > 1 ? "s" : ""}`] : [`${n} set here`];
      g.append(s3("rect", { x: r.x, y: r.y, width: r.w, height: r.h }), label2(r, count2, k));
      if (kind) g.addEventListener("click", () => enter(app, r.sides ? { ward: r, floor: f.id } : { yard: r.yard, floor: f.id }));
      svg.append(g);
    }
    const live = document.querySelector(`.floorwrap[data-floor="${CSS.escape(f.id)}"]`);
    if (live?.dataset.ready) scrolled.set(f.id, live.scrollLeft);
    const wrap = h("div", { class: "floorwrap", "data-floor": f.id }, svg);
    wrap.addEventListener("scroll", () => {
      if (wrap.isConnected) scrolled.set(f.id, wrap.scrollLeft);
    }, { passive: true });
    const tap2 = f.rooms.filter((r) => r.sides || r.yard);
    const first = tap2.length ? Math.max(0, Math.min((Math.min(...tap2.map((r) => r.x)) - b.x) * k, (Math.max(...tap2.map((r) => r.x + r.w)) - b.x) * k - screenW)) : 0;
    queueMicrotask(() => {
      if (!wrap.isConnected) return;
      wrap.scrollLeft = scrolled.get(f.id) ?? first;
      wrap.dataset.ready = "1";
    });
    const more = b.w * k > screenW + 2 ? " Swipe sideways to see the rest." : "";
    return h("div", {}, wrap, h("p", { class: "hint" }, `${f.note ?? "Not to scale."} Tap a ward or a yard.${more}`));
  }
  function label2(r, extra, k) {
    const lines = [...r.label.split("\n"), ...extra];
    const longest2 = Math.max(...lines.map((l) => l.length), 1);
    const fit2 = Math.min(13 / k, r.w * 0.92 / (longest2 * 0.64), r.h * 0.9 / (lines.length * 1.2));
    const fs = Math.max(8 / k, fit2);
    const top = r.y + r.h / 2 - lines.length * fs * 1.2 / 2 + fs;
    const t = s3("text", { x: r.x + r.w / 2, y: top, "font-size": fs.toFixed(2) });
    lines.forEach((l, i) => t.append(s3("tspan", { x: r.x + r.w / 2, dy: i ? (fs * 1.2).toFixed(2) : 0, class: i >= lines.length - extra.length ? "cnt" : "" }, l)));
    return t;
  }
  function enter(app, p) {
    if (!app.place) pushLayer("place");
    app.place = p;
    app.render();
    window.scrollTo(0, 0);
  }
  function leave(app) {
    if (!popLayer("place")) {
      app.place = null;
      app.render();
    }
  }
  function viewPlace(app, wide) {
    const p = app.place;
    const f = app.setup.floors?.find((x) => x.id === p.floor);
    const back = h("button", { class: "back placeback", onclick: () => leave(app) }, `\u2190 ${f?.name ?? "Back"}`);
    if ("ward" in p) {
      const sides = p.ward.sides ?? [];
      const rows = (app.setup.map ?? []).filter((r) => sides.includes(r.side));
      const side = (n) => app.world.sides.find((x) => x.name === n) ?? { name: n };
      const unmapped = sides.filter((n) => !rows.some((r) => r.side === n)).map(side);
      const drawn2 = new Set(rows.flatMap((r) => Array.from({ length: r.count }, (_, i) => `${r.side} ${r.first + i}`)));
      const mappedSides = rows.map((r) => r.side);
      const offMap = runsToShow(app).filter((r) => !drawn2.has(r) && mappedSides.some((sd) => onSide(r, sd))).sort();
      const rv = app.runsView, aisle = rv.aisle && rows.length > 0;
      return h(
        "div",
        { class: "placeview" },
        h("div", { class: "top" }, back, h("b", {}, p.ward.label.replace(/\n/g, " "))),
        h("p", { class: "hint" }, roomCounts(app, p.ward).join(" \xB7 ")),
        // Only a ward whose run order is known has an aisle to draw.
        rows.length ? h(
          "div",
          { class: "bar" },
          h("button", { onclick: () => setView(app, { aisle: !aisle }) }, aisle ? "Blocks" : "Aisle map"),
          aisle && !wide ? h("button", { onclick: () => setView(app, { turn: !rv.turn }) }, "Turn") : ""
        ) : "",
        aisle ? [
          drawMap(app, rows, wide ? null : rv.turn),
          offMap.length ? h("div", {}, h("div", { class: "sect" }, "Other runs"), offMap.map((r) => runButton(app, r, r))) : "",
          unmapped.length ? runBlocks(app, unmapped) : ""
        ] : runBlocks(app, sides.map(side)),
        ownHint(app),
        runLegend(app, runsToShow(app).filter((r) => sides.some((sd) => onSide(r, sd)))),
        h("p", { class: "hint" }, "Tap a run, then the dog.")
      );
    }
    const y = app.setup.yards.find((x) => x.id === p.yard);
    const name = y?.name ?? p.yard;
    const ids = yardDogs(app.world, p.yard);
    const { clashes, foes } = clashSets(app);
    const addHere = async () => {
      const id = await pickDog(app, `Add a dog to ${name}`, []);
      if (!id) return;
      if (yardDogs(app.world, p.yard).includes(id)) {
        toast(`${nameOf(app, id)} is already in ${name}`);
        return;
      }
      const v = app.world.visits.get(id);
      const bodies = [];
      if (!v || v.homeAt) {
        const st = await pickStay(app, id);
        if (!st) return;
        bodies.push({ kind: "in", dog: id, ...st });
      }
      bodies.push({ kind: "yard", dog: id, yard: p.yard });
      app.undo(await app.act(...bodies), `${nameOf(app, id)}: ${name}`);
    };
    return h(
      "div",
      { class: "placeview" },
      h("div", { class: "top" }, back, h("b", {}, name)),
      y?.desc ? h("p", { class: "hint" }, y.desc) : "",
      ids.length ? h("div", { class: "list" }, ids.map((id) => dogRow(app, id, clashes, foes))) : h("p", { class: "hint" }, "No dogs set to this yard today."),
      h("button", { class: "wide", onclick: addHere }, "+ Add a dog here")
    );
  }

  // src/ui/runs.ts
  var SVG2 = "http://www.w3.org/2000/svg";
  var s4 = (tag, attrs, ...kids) => {
    const el = document.createElementNS(SVG2, tag);
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
    el.append(...kids);
    return el;
  };
  var memo = /* @__PURE__ */ new WeakMap();
  function seen(app) {
    let m = memo.get(app.world);
    if (!m) {
      const occ = /* @__PURE__ */ new Map();
      for (const v of app.world.visits.values()) if (v.run && !v.homeAt) occ.set(v.run, [...occ.get(v.run) ?? [], v.dog]);
      const listed = listedRuns(app.world, [
        { from: "on the PPS list", rows: (app.board?.rows ?? []).flatMap((r) => r.dogs.map((dog) => ({ dog, run: r.run }))) },
        { from: "on the yard roster", rows: app.rosters.flatMap((r) => r.rows) }
      ]);
      m = { occ, own: ownersOf(app.world), listed, pps: runPps(app.board, app.world), clashes: clashSets(app).clashes };
      memo.set(app.world, m);
    }
    return m;
  }
  var occupants = (app) => seen(app).occ;
  var runsToShow = (app) => [.../* @__PURE__ */ new Set([...seen(app).occ.keys(), ...seen(app).own.keys(), ...seen(app).listed.keys()])];
  var ownText = (app, r, max = 99) => {
    const ds = seen(app).own.get(r) ?? [];
    return ds.length ? `(${ds.map((d) => app.world.dogs.get(d).name.slice(0, max)).join(", ")})` : "";
  };
  var ownHint = (app) => [...seen(app).own.keys()].some((r) => !seen(app).occ.has(r)) ? h("p", { class: "hint" }, "(Name) means the run is always that dog's, and the dog isn't in it now.") : "";
  function viewRuns(app, wide) {
    if (app.place) return viewPlace(app, wide);
    const sides = app.world.sides;
    const known = new Set(sides.map((sd) => sd.name));
    const stray = runsToShow(app).filter((r) => !known.has(r.split(" ")[0]));
    const map = app.setup.map;
    const floors = app.setup.floors ?? [];
    const rv = app.runsView;
    const setView2 = (p) => {
      Object.assign(rv, p);
      app.store.setKv("runsView", { ...rv });
      app.render();
    };
    const floor = floors.find((f) => f.id === (rv.floor ?? homeFloor(floors)));
    const showMap = !floor && !!map?.length && (wide || !floors.length && rv.map);
    return h(
      "div",
      {},
      h(
        "div",
        { class: "bar" },
        h("button", { onclick: async () => {
          const r = await pickRun(app, "Go to a run");
          if (r) runSheet(app, r);
        } }, "Find a run"),
        showMap && !wide ? h("button", { onclick: () => setView2({ turn: !rv.turn }) }, "Turn") : h("button", { onclick: () => addSide(app) }, "+ Side"),
        !floors.length && map?.length && !wide ? h(
          "span",
          { class: "seg" },
          h("button", { class: rv.map ? "" : "on", onclick: () => setView2({ map: false }) }, "List"),
          h("button", { class: rv.map ? "on" : "", onclick: () => setView2({ map: true }) }, "Map")
        ) : ""
      ),
      floors.length ? h(
        "div",
        { class: "seg full" },
        h("button", { class: floor ? "" : "on", onclick: () => setView2({ floor: "" }) }, "List"),
        floors.map((f) => h("button", { class: floor === f ? "on" : "", onclick: () => setView2({ floor: f.id }) }, f.name))
      ) : "",
      floor ? viewFloor(app, floor) : [
        !sides.length ? h("p", { class: "hint" }, "No sides yet. Load the setup file on Data, or add a side here: a short name and how many runs.") : "",
        showMap ? drawMap(app, map, wide ? null : rv.turn) : "",
        showMap && !wide ? "" : sideColumns(app, sides),
        !showMap || wide ? stray.length ? h("div", {}, h("div", { class: "sect" }, "Other runs"), stray.map((r) => runButton(app, r, r))) : "" : "",
        ownHint(app),
        runLegend(app, runsToShow(app)),
        h("p", { class: "hint" }, "Tap a run, then the dog. Or place every boarding dog from one photo:"),
        h("button", { class: "wide", onclick: () => boardPhoto(app) }, "Boarding list photo")
      ]
    );
  }
  var emptyText = (app, r, max = 99) => noDogs(app, r) ? "not for dogs" : ownText(app, r, max);
  function ppsMarks(app, r) {
    const ps = seen(app).pps.get(r);
    if (!ps) return "";
    const NAME3 = { am: "AM", pm: "PM", ew: "EW" }, TAIL = { waiting: "", started: "\u2026", done: " \u2713", off: "", group: "" };
    const gp = (p) => p.marks.filter((m) => m.half !== "ew").at(-1)?.step === "group";
    return h(
      "span",
      { class: "rpps" },
      ps.some((p) => p.mh) ? h("i", { class: "mh" }, "MH") : "",
      ps.some(gp) ? h("i", { class: "done" }, "GP") : "",
      ps.flatMap((p) => p.marks.filter((m) => m.step !== "group").map((m) => h("i", { class: m.step }, NAME3[m.half] + TAIL[m.step])))
    );
  }
  function runLegend(app, runs2) {
    const { pps: pps3, listed } = seen(app);
    const say = [
      runs2.some((r) => pps3.has(r)) ? "AM, PM, EW: on the PPS list today. \u2026 started, \u2713 done." : "",
      runs2.some((r) => pps3.get(r)?.some((p) => p.marks.some((m) => m.step === "group"))) ? "GP: in group play, so no PPS." : "",
      runs2.some((r) => !/\d/.test(r) && (pps3.has(r) || listed.has(r))) ? "?: the list gives the ward but no run number." : "",
      runs2.some((r) => listed.has(r)) ? "Dim name: a list gives it this run. Tap to put it there." : ""
    ].filter(Boolean);
    return say.length ? h("p", { class: "hint" }, say.join(" ")) : "";
  }
  function runButton(app, r, num) {
    const dogs = occupants(app).get(r) ?? [];
    const { clashes } = seen(app), due = seen(app).listed.get(r) ?? [];
    const red = isRed(app, r);
    const cls = ["run", dogs.length ? "" : "empty", noDogs(app, r) ? "nodog" : "", red ? "red" : "", dogs.some((d) => clashes.has(d)) ? "clash" : ""].filter(Boolean).join(" ");
    return h(
      "button",
      { class: cls, onclick: () => runSheet(app, r), "data-run": r },
      h("span", { class: "rnum" }, num),
      h(
        "span",
        { class: "rdog" },
        red ? h("b", {}, "RED ") : "",
        dogs.length ? dogs.map((d) => app.world.dogs.get(d)?.name ?? "?").join(", ") : emptyText(app, r) || (due.length ? "" : "."),
        due.length ? h("span", { class: "due" }, `${dogs.length || emptyText(app, r) ? " " : ""}${due.map((x) => app.world.dogs.get(x.dog).name).join(", ")}`) : ""
      ),
      ppsMarks(app, r)
    );
  }
  var isRed = (app, r) => app.world.runMarks.get(r) === "red" || (occupants(app).get(r) ?? []).some((d) => app.world.dogs.get(d)?.card === "red");
  function sideColumns(app, sides) {
    return h("div", { class: "runs" }, sides.map((sd) => {
      const runs2 = runsOn(sd, runsToShow(app)).map((r) => [r, r.slice(sd.name.length).trim() || sd.name]);
      if (!sd.count && !runs2.length) runs2.push([sd.name, ""]);
      return h(
        "div",
        { class: "col" },
        h("div", { class: "side-h" }, sd.name),
        runs2.map(([r, n]) => runButton(app, r, n)),
        sd.count ? "" : addRun(app, sd.name)
      );
    }));
  }
  function runBlocks(app, sides) {
    const one = sides.length === 1;
    return h("div", { class: one ? "" : "aisle" }, sides.map((sd) => {
      const runs2 = runsOn(sd, runsToShow(app));
      if (!sd.count && !runs2.length) runs2.push(sd.name);
      return h(
        "div",
        {},
        one ? "" : h("div", { class: "side-h" }, sd.name),
        h(
          "div",
          { class: "blocks", style: one ? `grid-template-rows:repeat(${Math.ceil(runs2.length / 2)},auto);grid-auto-flow:column;grid-template-columns:1fr 1fr` : "" },
          runs2.map((r) => runButton(app, r, r.slice(sd.name.length).trim() || "?"))
        ),
        sd.count ? "" : addRun(app, sd.name)
      );
    }));
  }
  var addRun = (app, side) => h("button", { class: "run add", onclick: async () => {
    const f = await form(`Run on ${side}`, [{ key: "n", label: "Number (empty for none)" }]);
    if (f) runSheet(app, f.n ? `${side} ${Number(f.n)}` : side);
  } }, "+ run");
  function drawMap(app, rows, turn) {
    const occ = occupants(app);
    const D = 150;
    const ys = rows.flatMap((r) => r.face === "s" ? [r.y, r.y + D] : [r.y - D, r.y]);
    const y0 = Math.min(...ys) - 10, y1 = Math.max(...ys) + 10;
    const x0 = Math.min(...rows.map((r) => r.x)) - 10, x1 = Math.max(...rows.map((r) => r.x + r.w)) + 10;
    const up = turn !== null;
    const k = up ? Math.max(1, 68 / Math.min(...rows.map((r) => r.w / r.count))) : 1;
    const svg = up ? s4("svg", { viewBox: `0 0 ${y1 - y0} ${(x1 - x0) * k}`, class: "map up", role: "img", "aria-label": "Run map" }) : s4("svg", { viewBox: `${x0} ${y0} ${x1 - x0} ${y1 - y0}`, class: "map", role: "img", "aria-label": "Run map" });
    for (const row of rows) {
      const bw = row.w / row.count;
      for (let i = 0; i < row.count; i++) {
        const run = `${row.side} ${row.first + i}`;
        const dogs = occ.get(run) ?? [];
        const who = dogs.length ? dogs.map((d) => app.world.dogs.get(d)?.name.slice(0, 7) ?? "") : [emptyText(app, run, 7)];
        const x = row.x + i * bw, y = row.face === "s" ? row.y : row.y - D;
        const g = s4("g", { class: "mrun" + (dogs.length ? " full" : "") + (noDogs(app, run) ? " nodog" : "") + (isRed(app, run) ? " red" : ""), tabindex: 0, "data-run": run });
        if (up) {
          const rx = turn ? y - y0 : y1 - (y + D);
          const ry = turn ? (x1 - x - bw) * k : (x - x0) * k;
          const mid3 = ry + bw * k / 2 + 7;
          g.append(
            s4("rect", { x: rx + 2, y: ry + 2, width: D - 4, height: bw * k - 4, rx: 6 }),
            s4("text", { x: rx + 10, y: mid3, class: "mnum" }, `${row.side}${row.first + i}`),
            s4("text", { x: rx + 50, y: mid3, class: "mdog" }, who.length > 1 ? `${who[0]} +${who.length - 1}` : who.join(""))
          );
        } else {
          g.append(
            s4("rect", { x: x + 2, y: y + 2, width: bw - 4, height: D - 4, rx: 6 }),
            s4("text", { x: x + bw / 2, y: row.face === "s" ? y + 30 : y + D - 14, class: "mnum" }, `${row.side}${row.first + i}`),
            s4("text", { x: x + bw / 2, y: y + D / 2 + 8, class: "mdog" }, who.join(" "))
          );
        }
        g.addEventListener("click", () => runSheet(app, run));
        svg.append(g);
      }
    }
    return h("div", { class: "mapwrap" }, svg, h("p", { class: "hint" }, [
      up ? "Map from the floor plan, turned to fit. Turn it until it matches where you stand." : "Map from the floor plan.",
      app.setup.mapChecked ? "" : "Numbering not yet checked against the wards."
    ].join(" ").trim()));
  }
  async function addSide(app) {
    const f = await form("Add a side", [
      { key: "name", label: "Short name", hint: "Like J, LSA or B", upper: true },
      { key: "count", label: "How many runs (empty if not known)" }
    ]);
    if (!f?.name) return;
    const n = Number(f.count);
    app.undo(await app.act({ kind: "side", name: f.name.toUpperCase().replace(/\s+/g, ""), ...n > 0 ? { count: Math.round(n) } : {} }), `Side ${f.name.toUpperCase()} added`);
  }
  async function runSheet(app, run) {
    const w = app.world;
    const occ = occupants(app).get(run) ?? [];
    const pic = h("div", { class: "shot" });
    const marked = w.runMarks.get(run) === "red" || occ.some((d2) => w.dogs.get(d2)?.card === "red");
    const redBtn = h("button", { class: "warn", disabled: marked }, marked ? "Red card noted" : "Red card");
    redBtn.addEventListener("click", async () => {
      const ls = occ.length ? await app.act(...occ.map((d2) => ({ kind: "mark", dog: d2, card: "red" }))) : await app.act({ kind: "mark", run, card: "red" });
      redBtn.textContent = "Red card noted";
      redBtn.disabled = true;
      app.undo(ls, `Red card on ${run}`);
    });
    let pick;
    let fromCard;
    const read = h("div", { class: "read" });
    const say = (...kids) => read.replaceChildren(...kids);
    const readIt = async (photo) => {
      say(h("p", { class: "hint" }, "Reading the card..."));
      const blob = await app.store.getPhoto(photo, "full");
      let r;
      try {
        r = await readCardPhoto(blob, regulars(app.world));
      } catch {
        say(h("p", { class: "hint" }, "Card reading isn't ready on this phone yet. Tap the dog below."));
        return;
      }
      if (!r.name || !r.letter) {
        say(h("p", { class: "hint" }, "Couldn't read a name. Tap the dog below."));
        return;
      }
      const btns = r.dogs.slice(0, 3).map((d2) => h("button", { class: "primary", onclick: () => pick?.(d2) }, `Put ${nameOf(app, d2)} in`));
      if (!btns.length) {
        fromCard = { name: r.name, letter: r.letter };
        btns.push(h("button", { class: "primary", onclick: () => pick?.("#new") }, newText(app, r.name, r.letter).add));
      }
      say(h("p", {}, `Card says ${r.name} ${r.letter}`), h("div", { class: "btns" }, ...btns));
    };
    const owners = seen(app).own.get(run) ?? [];
    const why = noDogs(app, run);
    const head = h(
      "div",
      { class: "runhead" },
      why ? h("div", { class: "foe-line" }, `Not for dogs. ${why}`) : "",
      owners.length ? h("p", {}, `${names(app, owners)}'s permanent run`) : "",
      occ.length ? h("p", {}, `In it now: ${occ.map((d2) => nameOf(app, d2)).join(", ")}`) : h("p", { class: "hint" }, "Empty"),
      h(
        "div",
        { class: "btns" },
        h("button", { onclick: async () => {
          const id2 = await app.shoot({ for: "card", run }, `Card on ${run}`);
          if (!id2) return;
          const url = await app.thumb(id2, "full");
          if (url) pic.replaceChildren(h("img", { src: url, alt: "Run card" }));
          await readIt(id2);
        } }, "Card photo"),
        redBtn,
        h("button", { onclick: () => pick?.("#own") }, "Permanent run")
      ),
      read,
      pic
    );
    const its = owners.filter((d2) => !occ.includes(d2)).map((id2) => ({ id: id2, sub: "its permanent run" }));
    const last = [...w.dogs.values()].filter((d2) => d2.lastRun?.run === run && !occ.includes(d2.id) && !owners.includes(d2.id)).sort((a, b) => b.lastRun.day < a.lastRun.day ? -1 : 1).map((d2) => ({ id: d2.id, sub: `last time here, ${d2.lastRun.day.slice(5).replace("-", "/")}` }));
    const due = (seen(app).listed.get(run) ?? []).map((x) => ({ id: x.dog, sub: `${x.from}, ${run}` }));
    const top = [...due, ...[...its, ...last].filter((l) => !due.some((x) => x.id === l.id))];
    const noRun = [...w.visits.values()].filter((v) => !v.homeAt && !v.run && !top.some((l) => l.id === v.dog)).map((v) => ({ id: v.dog, sub: "in, no run" }));
    const exp = app.expected.filter((id2) => !w.visits.has(id2) && !top.some((l) => l.id === id2)).map((id2) => ({ id: id2, sub: "expected" }));
    const id = await pickDog(app, `Run ${run}: who goes in?`, [...top, ...noRun, ...exp], { head, bind: (p) => {
      pick = p;
    }, prefill: () => fromCard });
    if (!id) return;
    if (id === "#own") return markOwn(app, run);
    if (!await okRun(app, run)) {
      const other = await pickRunFor(app, id, app.world.dogs.get(id)?.lastRun?.run);
      if (!other) return;
      run = other;
    }
    const was = app.world.visits.get(id);
    const s5 = !was || was.homeAt ? await pickStay(app, id) : void 0;
    if (s5 === null) return;
    const now = app.world;
    const d = now.dogs.get(id);
    const red = now.runMarks.get(run) === "red";
    app.undo(await app.act(...s5 ? [{ kind: "in", dog: id, ...s5 }] : [], { kind: "place", dog: id, run }), `${label(d)} in ${run}`);
    if (red) toast(`${label(d)}: RED CARD`, { red: true });
  }
  async function markOwn(app, run) {
    const owners = seen(app).own.get(run) ?? [];
    if (owners.length) {
      const r = await choose(`${run}: ${names(app, owners)}'s permanent run`, [
        ...owners.map((d) => ({ label: `Remove ${nameOf(app, d)}`, value: d, warn: true })),
        { label: "Add another dog", value: "#add" }
      ]);
      if (!r) return;
      if (r !== "#add") {
        app.undo(await app.act({ kind: "own", dog: r }), "Permanent run removed");
        return;
      }
    }
    const inIt = (occupants(app).get(run) ?? []).filter((d) => !owners.includes(d));
    const last = [...app.world.dogs.values()].filter((d) => d.lastRun?.run === run && !inIt.includes(d.id) && !owners.includes(d.id));
    const id = await pickDog(app, `${run}: whose permanent run?`, [...inIt.map((d) => ({ id: d, sub: "in it now" })), ...last.map((d) => ({ id: d.id, sub: "last time here" }))]);
    if (id && !owners.includes(id)) app.undo(await app.act({ kind: "own", dog: id, run }), `${run} is ${nameOf(app, id)}'s permanent run`);
  }

  // src/ui/faces.ts
  function viewFaces(app, all) {
    const w = app.world;
    const dogs = regulars(w).filter((d) => all.v || w.visits.has(d.id) && !w.visits.get(d.id).homeAt).sort((a, b) => (all.v ? 0 : hereRank(a, w) - hereRank(b, w)) || label(a).localeCompare(label(b)));
    const grid = h("div", { class: "grid" + (app.facesQuiz ? " quiz" : "") }, dogs.map((d) => {
      const cell = h("button", { class: "cell", "data-dog": d.id }, badged(faceEl(app, d), d), h("span", { class: "lbl" }, label(d)));
      cell.addEventListener("click", () => {
        if (app.facesQuiz && !cell.classList.contains("shown")) cell.classList.add("shown");
        else app.openDog(d.id);
      });
      return cell;
    }));
    return h(
      "div",
      {},
      h("div", { class: "bar" }, h(
        "span",
        { class: "seg" },
        h("button", { class: all.v ? "" : "on", onclick: () => {
          all.v = false;
          app.render();
        } }, "Here today"),
        h("button", { class: all.v ? "on" : "", onclick: () => {
          all.v = true;
          app.render();
        } }, "All dogs"),
        h("button", { class: app.facesQuiz ? "on" : "", onclick: () => {
          app.facesQuiz = !app.facesQuiz;
          app.render();
        } }, "Hide names")
      )),
      dogs.some((d) => d.usual) ? h("p", { class: "hint key" }, h("span", {}, stayIcon("daycare"), "daycare dog"), h("span", {}, stayIcon("boarder"), "boarding dog")) : "",
      dogs.length ? grid : h("p", { class: "empty" }, "No dogs yet."),
      h("p", { class: "hint" }, `${dogs.filter((d) => d.face).length} of ${dogs.length} have a face photo. Add one on the dog's screen.`)
    );
  }

  // src/core/watch.ts
  function watchList(w, yardId, scope, roster) {
    const here = [...w.visits.values()].filter((v) => !v.homeAt);
    const byName2 = (a, b) => label(w.dogs.get(a)).localeCompare(label(w.dogs.get(b)));
    const byRank = (a, b) => hereRank(w.dogs.get(a), w) - hereRank(w.dogs.get(b), w) || byName2(a, b);
    const listed = new Set(roster);
    const isIn3 = (v) => v.yard === yardId;
    const inYard = here.filter(isIn3).map((v) => v.dog).sort(byRank);
    const expected = [...listed].filter((id) => {
      const v = w.visits.get(id);
      return w.dogs.has(id) && (!v || !v.homeAt && !v.yard);
    }).sort(byName2);
    const last = listed.size ? [] : here.filter((v) => v.group && v.was?.yard === yardId).map((v) => v.dog).sort(byName2);
    const mine = [
      ...inYard.map((id) => ({ id, inYard: true, expected: false })),
      ...expected.map((id) => ({ id, inYard: false, expected: true })),
      ...last.map((id) => ({ id, inYard: false, expected: true, was: true }))
    ];
    if (scope === "now") return mine;
    const other = here.filter((v) => !isIn3(v) && !expected.includes(v.dog) && !last.includes(v.dog)).map((v) => v.dog).sort(byRank);
    return [...mine, ...other.map((id) => ({ id, inYard: false, expected: false }))];
  }
  function pageList(xs, size) {
    const n = Math.max(1, Math.floor(size));
    const out = [];
    for (let i = 0; i < xs.length; i += n) out.push(xs.slice(i, i + n));
    return out;
  }
  function defaultWatchYard(w, yards2, current, rosterOf2 = () => []) {
    if (current && yards2.some((y) => y.id === current)) return current;
    let best = yards2[0]?.id ?? "";
    let bestN = -1;
    for (const y of yards2) {
      const n = watchList(w, y.id, "now", rosterOf2(y.id)).length;
      if (n > bestN) {
        bestN = n;
        best = y.id;
      }
    }
    return best;
  }

  // src/ui/watchsend.ts
  var PAGE = 6;
  var COLS2 = 2;
  var CELL = 380;
  var R = 145;
  var NAME2 = 42;
  function fit(g, s5, max) {
    if (g.measureText(s5).width <= max) return s5;
    while (s5.length > 1 && g.measureText(s5 + "\u2026").width > max) s5 = s5.slice(0, -1);
    return s5 + "\u2026";
  }
  async function drawCard(cells) {
    const rows = Math.max(1, Math.ceil(cells.length / COLS2));
    const cv = document.createElement("canvas");
    cv.width = COLS2 * CELL;
    cv.height = rows * CELL;
    const g = cv.getContext("2d");
    g.fillStyle = "#111";
    g.fillRect(0, 0, cv.width, cv.height);
    g.textAlign = "center";
    for (let i = 0; i < cells.length; i++) {
      const c = cells[i];
      const cx = i % COLS2 * CELL + CELL / 2;
      const cy = Math.floor(i / COLS2) * CELL + CELL / 2 - 26;
      g.globalAlpha = c.away ? 0.35 : 1;
      let drew = false;
      if (c.blob) {
        try {
          const bmp = await createImageBitmap(c.blob);
          g.save();
          g.beginPath();
          g.arc(cx, cy, R, 0, Math.PI * 2);
          g.clip();
          const s5 = Math.max(R * 2 / bmp.width, R * 2 / bmp.height);
          g.drawImage(bmp, cx - bmp.width * s5 / 2, cy - bmp.height * s5 / 2, bmp.width * s5, bmp.height * s5);
          g.restore();
          bmp.close();
          drew = true;
        } catch {
        }
      }
      if (!drew) {
        g.fillStyle = `hsl(${hue(c.id)} 45% 42%)`;
        g.beginPath();
        g.arc(cx, cy, R, 0, Math.PI * 2);
        g.fill();
        g.fillStyle = "#fff";
        g.font = `bold ${R}px system-ui, sans-serif`;
        g.textBaseline = "middle";
        g.fillText((c.name.slice(0, 1) + c.letter).toUpperCase(), cx, cy + 4);
      }
      g.fillStyle = "#fff";
      g.font = `600 ${NAME2}px system-ui, sans-serif`;
      g.textBaseline = "top";
      g.fillText(fit(g, c.name, CELL - 24), cx, cy + R + 18);
    }
    g.globalAlpha = 1;
    return cv.toDataURL("image/png");
  }
  function buildIcon() {
    const cv = document.createElement("canvas");
    cv.width = 96;
    cv.height = 96;
    const g = cv.getContext("2d");
    g.fillStyle = "#2b6cb0";
    g.beginPath();
    g.arc(48, 48, 48, 0, Math.PI * 2);
    g.fill();
    g.font = "56px system-ui, sans-serif";
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText("\u{1F436}", 48, 52);
    return cv.toDataURL("image/png");
  }
  async function watchNotify(app, yardId, list) {
    if (!list.length) return { ok: false, reason: "empty" };
    if (!("Notification" in window) || !("serviceWorker" in navigator)) return { ok: false, reason: "unsupported" };
    let perm = Notification.permission;
    if (perm === "default") perm = await Notification.requestPermission();
    if (perm !== "granted") return { ok: false, reason: "denied" };
    const cells = [];
    for (const wd of list) {
      const d = app.world.dogs.get(wd.id);
      if (!d) continue;
      const blob = d.face ? await app.store.getPhoto(d.face, "thumb") : void 0;
      cells.push({ id: wd.id, name: label(d), letter: d.letter, away: wd.expected, blob });
    }
    const reg = await navigator.serviceWorker.ready;
    const yname = yardName(app.setup, yardId);
    const groups = pageList(cells, PAGE);
    const icon = buildIcon();
    for (const n of await reg.getNotifications()) {
      if (typeof n.tag === "string" && n.tag.startsWith("watch-")) n.close();
    }
    for (let i = 0; i < groups.length; i++) {
      const image = await drawCard(groups[i]);
      const mark2 = groups.length > 1 ? ` (${i + 1}/${groups.length})` : "";
      const opts = {
        body: groups[i].map((c) => c.name).join(" \xB7 "),
        image,
        icon,
        badge: icon,
        tag: `watch-${yardId}-${i}`,
        renotify: true,
        silent: i > 0
        // only the first page buzzes the wrist
      };
      await reg.showNotification(`${yname} \u2014 ${list.length} dog${list.length === 1 ? "" : "s"}${mark2}`, opts);
    }
    return { ok: true, cards: groups.length };
  }

  // src/ui/watch.ts
  var keysWired = false;
  var rosterOf = (app, yard) => app.rosters.filter((r) => r.yard === yard).flatMap((r) => r.rows.map((x) => x.dog));
  var listOf = (app) => watchList(app.world, app.watch.yard, app.watch.scope, rosterOf(app, app.watch.yard));
  function go(app, n) {
    const len = listOf(app).length;
    app.watch.index = Math.max(0, Math.min(len - 1, n));
    app.render();
  }
  async function sendToWatch(app) {
    const r = await watchNotify(app, app.watch.yard, listOf(app));
    if (r.ok) toast(r.cards > 1 ? `Sent ${r.cards} cards to your watch \u2014 swipe to see all` : "Sent to your watch");
    else if (r.reason === "empty") toast(app.watch.scope === "now" ? "No dogs in this yard right now." : "No dogs logged for today yet.");
    else if (r.reason === "denied") toast("Allow notifications on this phone to send to your watch.");
    else toast("This phone can't send watch notifications.");
  }
  function countText(app, yard) {
    const all = watchList(app.world, yard, "now", rosterOf(app, yard)), due = all.filter((x) => x.expected).length;
    return `${all.length - due} here${due ? `, ${due} not yet` : ""}`;
  }
  async function hereNow(app, dog) {
    const yard = app.watch.yard, run = app.rosters.find((r) => r.yard === yard)?.rows.find((x) => x.dog === dog)?.run;
    app.undo(await app.act(...rosterBodies(app.world, yard, [{ dog, ...run ? { run } : {} }])), `${nameOf(app, dog)} is in ${yardName(app.setup, yard)}`);
  }
  async function pickWatchYard(app) {
    const got = await choose("Which yard are you in?", yardsToday(app).map((y) => ({
      label: y.name,
      value: y.id,
      sub: countText(app, y.id) + (y.desc ? ` \xB7 ${y.desc}` : "")
    })));
    if (got) {
      app.watch.yard = got;
      app.watch.index = 0;
      void app.store.setKv("watchYard", got);
      app.render();
    }
  }
  function viewWatch(app) {
    const yards2 = yardsToday(app);
    if (!yards2.length) return h("div", { class: "watch" }, h("p", { class: "empty" }, "Load a setup file on Data to use Watch."));
    const want = defaultWatchYard(app.world, yards2, app.watch.yard, (y) => rosterOf(app, y));
    if (want !== app.watch.yard) {
      app.watch.yard = want;
      app.watch.index = 0;
    }
    const items = listOf(app);
    const n = items.length;
    if (app.watch.index >= n) app.watch.index = Math.max(0, n - 1);
    const i = app.watch.index;
    const full = app.watch.mode === "full";
    if (!keysWired) {
      keysWired = true;
      window.addEventListener("keydown", (e) => {
        if (app.tab !== "watch" || app.dog) return;
        if (e.key === "ArrowLeft") go(app, app.watch.index - 1);
        else if (e.key === "ArrowRight") go(app, app.watch.index + 1);
      });
    }
    const seg = (on, text, onclick) => h("button", { class: on ? "on" : "", onclick }, text);
    const bar = h(
      "div",
      { class: "watchbar" },
      h("button", { class: "wyard", onclick: () => void pickWatchYard(app) }, h("span", { class: "pin" }, "\u{1F4CD}"), yardName(app.setup, app.watch.yard), " \u25BE"),
      h(
        "span",
        { class: "seg wtog" },
        seg(full, "Full", () => {
          app.watch.mode = "full";
          app.render();
        }),
        seg(!full, "Card", () => {
          app.watch.mode = "card";
          app.render();
        })
      ),
      h(
        "span",
        { class: "seg wscope" },
        seg(app.watch.scope === "now", "Now", () => {
          app.watch.scope = "now";
          app.watch.index = 0;
          app.render();
        }),
        seg(app.watch.scope === "all", "All", () => {
          app.watch.scope = "all";
          app.watch.index = 0;
          app.render();
        })
      ),
      h("button", { class: "wsend", "aria-label": "Send faces to your watch", title: "Send to watch", onclick: () => void sendToWatch(app) }, "\u231A")
    );
    if (!n) {
      const msg = app.watch.scope === "now" ? `No dogs should be in ${yardName(app.setup, app.watch.yard)} right now.` : `No dogs logged in today for ${yardName(app.setup, app.watch.yard)}.`;
      return h("div", { class: "watch" }, bar, h("div", { class: "watch-empty" }, h("div", { class: "paw" }, "\u{1F43E}"), h("p", {}, msg)));
    }
    let dragged = false;
    const slide = (wd) => {
      const d = app.world.dogs.get(wd.id);
      const name = label(d);
      const basis = wd.was ? `Last here ${weekday(dayOf(app.world.visits.get(wd.id).was.at))}, not put in a yard today` : wd.expected ? "On the roster, not here yet" : shouldBe(app.world, wd.id, app.now(), app.setup, groupOf(app, wd.id)).text;
      const here = wd.expected ? h("button", { class: "primary whereb", onclick: (e) => {
        e.stopPropagation();
        if (!dragged) void hereNow(app, wd.id);
      } }, "Here now") : null;
      const faceNode = d.face ? faceEl(app, d, full ? "wface big" : "wface") : h("div", { class: "wface nophoto" }, h("div", { class: "cam" }, "\u{1F4F7}"), h("div", {}, "no photo yet"));
      if (full) {
        const s5 = h(
          "div",
          { class: `wslide${wd.expected ? " away" : ""}` },
          faceNode,
          h(
            "div",
            { class: "wscrim" },
            h("div", { class: "wname" }, name),
            h("div", { class: "wbasis" }, basis),
            d.face ? null : h("div", { class: "wadd" }, "tap to add a face"),
            here
          )
        );
        s5.addEventListener("click", () => {
          if (!dragged) app.openDog(wd.id);
        });
        return s5;
      }
      return h(
        "div",
        { class: `wslide wcard${wd.expected ? " away" : ""}` },
        faceNode,
        h("div", { class: "wname" }, name),
        h("div", { class: "wbasis" }, basis),
        here,
        h("button", { class: "primary wopen", onclick: () => app.openDog(wd.id) }, `Open ${name}`)
      );
    };
    const track = h("div", { class: "wtrack", style: `transform:translateX(${-i * 100}%)` }, items.map(slide));
    const stage = h("div", { class: "wstage" }, track);
    let down = false, x0 = 0, dx = 0;
    stage.addEventListener("pointerdown", (e) => {
      down = true;
      dragged = false;
      x0 = e.clientX;
      dx = 0;
      track.style.transition = "none";
    });
    stage.addEventListener("pointermove", (e) => {
      if (!down) return;
      dx = e.clientX - x0;
      if (Math.abs(dx) > 6) dragged = true;
      track.style.transform = `translateX(calc(${-i * 100}% + ${dx}px))`;
    });
    const up = () => {
      if (!down) return;
      down = false;
      const w = stage.clientWidth || 1;
      if (dx < -w * 0.17) go(app, i + 1);
      else if (dx > w * 0.17) go(app, i - 1);
      else {
        track.style.transition = "transform .2s ease";
        track.style.transform = `translateX(${-i * 100}%)`;
      }
      dx = 0;
    };
    stage.addEventListener("pointerup", up);
    stage.addEventListener("pointercancel", up);
    stage.addEventListener("pointerleave", up);
    const dots = h(
      "div",
      { class: "wdots" },
      items.map((_, k) => h("span", { class: "dot" + (k === i ? " on" : "") })),
      h("span", { class: "wcount" }, `${i + 1} / ${n}`)
    );
    return h(
      "div",
      { class: "watch " + (full ? "watch-full" : "watch-card") },
      bar,
      h(
        "div",
        { class: "wstagewrap" },
        stage,
        h("button", { class: "wedge l", "aria-label": "Previous dog", onclick: () => go(app, i - 1) }, "\u2039"),
        h("button", { class: "wedge r", "aria-label": "Next dog", onclick: () => go(app, i + 1) }, "\u203A"),
        dots
      )
    );
  }

  // src/core/types.ts
  var TYPE_IDS = ["daycare", "boarder", "group", "small", "big", "lunch", "half", "red", "yellow", "enemy", "expected", "home"];
  var TYPE_NAMES = {
    daycare: "Daycare",
    boarder: "Boarding",
    group: "Boarding, in group play",
    small: "Small",
    big: "Big",
    lunch: "Lunch dog",
    half: "Half day",
    red: "Red card",
    yellow: "Yellow card",
    enemy: "Has an enemy in",
    expected: "Expected",
    home: "Gone home"
  };
  function typeOf(w, setup) {
    const t = Object.fromEntries(TYPE_IDS.map((k) => [k, []]));
    const size = new Map(setup.yards.map((y) => [y.id, y.size]));
    for (const v of w.visits.values()) {
      if (v.homeAt) {
        t.home.push(v.dog);
        continue;
      }
      t[v.stay].push(v.dog);
      if (v.stay === "boarder" && v.group) t.group.push(v.dog);
      const yard = v.yard ?? v.was?.yard, sz = yard ? size.get(yard) : void 0;
      if (sz) t[sz].push(v.dog);
      if (v.tags.has("lunch")) t.lunch.push(v.dog);
      if (v.tags.has("half")) t.half.push(v.dog);
      const card = w.dogs.get(v.dog)?.card;
      if (card) t[card].push(v.dog);
    }
    for (const [a, b] of enemyStatus(w).inBoth) for (const d of [a, b]) if (!t.enemy.includes(d)) t.enemy.push(d);
    return t;
  }

  // src/ui/types.ts
  function viewTypes(app) {
    const t = typeOf(app.world, app.setup);
    t.expected = app.expected.filter((id) => !app.world.visits.has(id));
    const here = t.daycare.length + t.boarder.length;
    const bar = h(
      "div",
      { class: "compo", "aria-label": `${t.daycare.length} daycare, ${t.boarder.length} boarders` },
      here ? [h("span", { class: "t-daycare", style: `width:${100 * t.daycare.length / here}%` }), h("span", { class: "t-boarder", style: `width:${100 * t.boarder.length / here}%` })] : ""
    );
    return h(
      "div",
      {},
      h("h3", {}, `${here} here: ${t.daycare.length} daycare, ${t.boarder.length} boarders`),
      bar,
      TYPE_IDS.map((k) => h(
        "button",
        { class: "type", onclick: async () => {
          if (!t[k].length) return;
          const id = await choose(TYPE_NAMES[k], t[k].map((d) => ({ label: nameOf(app, d), value: d })));
          if (id) app.openDog(id);
        } },
        k === "daycare" || k === "boarder" ? stayIcon(k) : h("span", { class: `chip t-${k}` }),
        h("span", {}, TYPE_NAMES[k], h("small", {}, app.setup.types?.[k] ?? "")),
        h("span", { class: "tc" }, String(t[k].length))
      )),
      app.setup.types ? "" : h("p", { class: "hint" }, "What each type means comes with the setup file.")
    );
  }

  // src/ui/alltime.ts
  var MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  var longDate = (day) => {
    const [y, m, d] = day.split("-").map(Number);
    return `${MONTHS[m - 1]} ${d}, ${y}`;
  };
  function viewAllTime(app) {
    const a = allTime(app.lines, app.now());
    const back = h("button", { class: "small back", onclick: () => {
      app.me.view = "today";
      app.render();
    } }, "\u2039 Me");
    if (!a.activeDays) {
      return h(
        "div",
        { class: "alltime" },
        back,
        h("h2", {}, "All-time totals"),
        h("p", { class: "hint" }, "Nothing recorded yet. Your totals build up as you work.")
      );
    }
    const head = [
      ["shifts", "Shifts", String(a.shifts)],
      ["hours", "Hours", hm(a.minutes)],
      ["pps", "PPS done", String(a.pps)],
      ["pulled", "Dogs pulled", String(a.pulled)],
      ["yard", "Yard time", hm(a.yardMinutes)]
    ];
    return h(
      "div",
      { class: "alltime" },
      back,
      h("h2", {}, "All-time totals"),
      h("p", { class: "why" }, a.shifts ? `${a.shifts} shift${a.shifts === 1 ? "" : "s"} recorded since ${longDate(a.since)}` : `Recorded since ${longDate(a.since)}`),
      h("div", { class: "tiles" }, head.map(([k, label3, n]) => h(
        "div",
        { class: "tile", "data-stat": k },
        h("span", { class: "tn" }, n),
        h("span", { class: "tl" }, label3)
      ))),
      h("h3", {}, "Each count"),
      // The PPS tile count folds into "PPS done" above, so it is left out of this list.
      h("div", { class: "sums" }, COUNTS.filter((c) => c.key !== "pps").map((c) => h(
        "div",
        { class: "srow", "data-stat": c.key },
        h("span", { class: "sl" }, c.label),
        h("span", { class: "tn" }, String(a.counts[c.key]))
      ))),
      h("p", { class: "hint" }, "What you have recorded in Runboard \u2014 your own work.")
    );
  }

  // src/app.ts
  var dataUrlToBlob = (u) => {
    const [head, b64] = u.split(",");
    const bin = atob(b64);
    const a = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) a[i] = bin.charCodeAt(i);
    return new Blob([a], { type: head.slice(5).split(";")[0] });
  };
  var main = document.getElementById("main");
  var sub = document.getElementById("sub");
  var dogSheet = h("div", { class: "sheet dog" });
  var urls = /* @__PURE__ */ new Map();
  var looked = /* @__PURE__ */ new Map();
  var allFaces = { v: false };
  var shownDay = "";
  async function start() {
    const store = await openStore();
    const raw = await store.getKv("setup");
    const parsed = raw ? parseSetup(raw) : null;
    const setup = parsed?.ok ? parsed.setup : EMPTY_SETUP;
    const savedAt = await store.getKv("savedAt");
    const rosterDays = await store.getKv("rosterDays") ?? ROSTER_DAYS;
    const stale = cardsToDrop(await store.photoIds(), today(), false, rosterDays);
    if (stale.length) await store.dropPhotos(stale);
    for (const [k, v] of Object.entries(await store.getKv("looked") ?? {})) looked.set(k, v);
    const log = await store.all();
    const app = {
      store,
      setup,
      log,
      lines: log,
      world: replay([], setup, today()),
      expected: [],
      rosters: [],
      board: null,
      nextPps: null,
      pps: null,
      care: false,
      tab: "today",
      dog: null,
      query: "",
      facesQuiz: false,
      watch: { yard: await store.getKv("watchYard") ?? "", scope: "now", mode: "full", index: 0 },
      me: { view: "today" },
      persisted: null,
      rosterDays,
      version: "202701010552",
      savedAt,
      runsView: await store.getKv("runsView").then((v) => ({
        map: false,
        turn: false,
        whole: false,
        aisle: false,
        ...v,
        floor: v?.whole === void 0 ? null : v.floor ?? null
        // kept from before the big tiles: open on them once
      })),
      place: null,
      now: () => /* @__PURE__ */ new Date(),
      async act(...bodies) {
        const now = /* @__PURE__ */ new Date();
        const ls = bodies.map((b) => makeLine(b, now));
        for (const l of ls) await store.add(l);
        app.log.push(...ls);
        recompute();
        app.render();
        return ls;
      },
      undo(ls, msg, photos = []) {
        toast(msg, { action: ["Undo", async () => {
          await app.act(...ls.map((l) => ({ kind: "void", of: l.id })));
          if (photos.length) await store.dropPhotos(photos);
          toast("Undone");
        }] });
      },
      render,
      // A tab closes the dog, any ward and the PPS screen, and steps history back with them, so no Back press is left doing nothing.
      go(tab) {
        app.tab = tab;
        app.dog = null;
        app.place = null;
        app.pps = null;
        app.care = false;
        app.me.view = "today";
        app.query = "";
        render();
        window.scrollTo(0, 0);
        unwind();
      },
      openDog(id) {
        if (id && !app.dog) pushLayer("dog");
        if (!id && app.dog && popLayer("dog")) return;
        app.dog = id;
        if (id) {
          looked.set(id, Date.now());
          store.setKv("looked", Object.fromEntries(looked));
        }
        render();
      },
      async thumb(photo, which = "thumb") {
        const key = `${which}:${photo}`;
        if (!urls.has(key)) {
          const b = await store.getPhoto(photo, which);
          if (!b) return void 0;
          urls.set(key, URL.createObjectURL(b));
        }
        return urls.get(key);
      },
      async shoot(p, title, edit2) {
        await store.setKv("pending", p);
        let full = await camera(title, p.for === "card" ? "Dog's name in the box" : void 0, p.for === "sheet" || p.for === "pps");
        await store.setKv("pending", null);
        if (!full) return null;
        if (edit2) {
          const e = await edit2(full);
          if (!e) return null;
          full = e;
        }
        const id = p.for === "face" ? `face-${Date.now().toString(36)}` : `${p.for}-${app.world.day}-${Date.now().toString(36)}`;
        await store.putPhoto(id, full, await shrink(full, 240));
        return id;
      },
      async loadSetup(text) {
        let json;
        try {
          json = JSON.parse(text);
        } catch {
          return "That is not a setup file.";
        }
        const r = parseSetup(json);
        if (!r.ok) return `Setup file refused: ${r.why}. Nothing changed.`;
        await store.setKv("setup", r.setup);
        app.setup = r.setup;
        recompute();
        render();
        return `Setup loaded: ${r.setup.sides.length} sides, ${r.setup.yards.length} yards.`;
      },
      async saveSetup(next) {
        const r = parseSetup(next);
        if (!r.ok) return `Change refused: ${r.why}. Nothing changed.`;
        await store.setKv("setup", r.setup);
        app.setup = r.setup;
        recompute();
        render();
        return null;
      },
      async restore(text) {
        const t = text.trimStart();
        if (t.startsWith("{") && t.includes('"faces"')) return restoreFaces(t);
        const read = parseDayFile(text);
        const { bad } = read;
        if (!read.lines.length) return bad ? `No lines read (${bad} bad). Is it a day file?` : "The file is empty.";
        let { lines, joined, ask } = joinKnownDogs(read.lines, app.world.dogs);
        if (ask.length) {
          const which = /* @__PURE__ */ new Map();
          for (const a of ask) {
            const d = app.world.dogs.get(a.dog);
            const got = await choose(`Which one is your ${label(d)}?`, [
              ...read.lines.filter((l) => l.kind === "dog" && a.seeds.includes(l.id)).map((l) => ({ label: `${l.name} ${l.letter}${l.tell ? `, ${l.tell}` : ""}`, value: l.id, sub: l.archived ? `${l.archived} card` : "" })),
              { label: "Neither, or not sure", value: null, sub: "Keeps them apart" }
            ], { head: h("div", { class: "why" }, faceEl(app, d, "mid"), h("p", { class: "hint" }, `The file has ${a.seeds.length} dogs named ${d.name} ${d.letter}. This is the one on your phone.`)) });
            which.set(a.dog, got);
          }
          ({ lines, joined } = joinKnownDogs(read.lines, app.world.dogs, void 0, which));
        }
        const added = await store.merge(lines);
        app.log = await store.all();
        recompute();
        render();
        return `Restored ${added} new lines${lines.length > added ? `, ${lines.length - added} were already here` : ""}${joined ? `. ${joined} dog${joined === 1 ? " was" : "s were"} already on the phone` : ""}${bad ? `. ${bad} bad lines skipped` : ""}.`;
      }
    };
    async function restoreFaces(text) {
      let n = 0;
      try {
        const f = JSON.parse(text);
        for (const [id, url] of Object.entries(f.faces ?? {})) {
          if (!/^face-[\w-]+$/.test(id) || !url.startsWith("data:image/")) continue;
          const full = dataUrlToBlob(url);
          await store.putPhoto(id, full, await shrink(full, 240));
          n++;
        }
      } catch {
        return "That faces file could not be read.";
      }
      render();
      return `${n} face photos restored.`;
    }
    function recompute() {
      const day = today();
      app.lines = joinSame(app.log);
      app.world = replay(app.lines, app.setup, day);
      app.rosters = rostersToday(app.lines, day);
      app.board = ppsBoard(app.lines, day);
      app.nextPps = ppsBoard(app.lines, daysBefore(day, -1));
      const onRoster = [...new Set(app.rosters.flatMap((r) => r.rows.map((x) => x.dog)))].filter((d) => app.world.dogs.has(d) && !app.world.visits.has(d));
      app.expected = [...onRoster, ...expectedToday(app.lines, app.world, day).filter((d) => !onRoster.includes(d))];
      shownDay = day;
    }
    function render() {
      const wide = main.clientWidth >= 600 || window.innerWidth >= 900;
      let view;
      switch (app.tab) {
        case "watch":
          view = viewWatch(app);
          break;
        case "runs":
          view = viewRuns(app, wide && !app.dog);
          break;
        case "faces":
          view = viewFaces(app, allFaces);
          break;
        case "types":
          view = viewTypes(app);
          break;
        case "me":
          view = app.me.view === "alltime" ? viewAllTime(app) : viewMe(app);
          break;
        case "data":
          view = viewData(app);
          break;
        default:
          view = viewToday(app, looked);
      }
      main.replaceChildren(view);
      document.querySelectorAll("#tabs button").forEach((b) => b.classList.toggle("on", b.dataset.v === app.tab));
      const d = /* @__PURE__ */ new Date();
      sub.textContent = `${d.toLocaleDateString([], { weekday: "short", month: "numeric", day: "numeric" })} \xB7 ${MODE_NAME[app.world.mode]}`;
      if (app.dog) {
        dogSheet.replaceChildren(h("div", { class: "dog-in" }, viewDog(app, app.dog)));
        if (!dogSheet.isConnected) document.body.insertBefore(dogSheet, main.nextSibling);
      } else dogSheet.remove();
      document.body.classList.toggle("split", !!app.dog);
    }
    document.querySelectorAll("#tabs button").forEach((b) => b.addEventListener("click", () => app.go(b.dataset.v)));
    window.addEventListener("popstate", () => {
      const s5 = navState();
      const was = shownBefore();
      const over = [...document.querySelectorAll(OVERLAY)].at(-1);
      if (over && was.rb > s5.rb) {
        history.pushState(was, "");
        noteShown();
        const cancels = [...over.querySelectorAll("[data-cancel]")];
        (cancels.find((b) => !b.closest(".hidden")) ?? cancels[0])?.click();
        return;
      }
      noteShown();
      let changed = false;
      if (!s5.dog && app.dog) {
        app.dog = null;
        changed = true;
      }
      if (!s5.place && app.place) {
        app.place = null;
        changed = true;
      }
      if (!s5.pps && app.pps) {
        app.pps = null;
        changed = true;
      }
      if (!s5.care && app.care) {
        app.care = false;
        changed = true;
      }
      if (changed) render();
    });
    recompute();
    render();
    store.photoIds().then((ids) => {
      const s5 = dtsToDrop(ids, app.world);
      if (s5.length) store.dropPhotos(s5);
    });
    unwind();
    window.rb = app;
    const tick = () => {
      const typing = document.activeElement instanceof HTMLInputElement;
      if (today() !== shownDay) store.photoIds().then((ids) => {
        const s5 = [...cardsToDrop(ids, today(), false, app.rosterDays), ...dtsToDrop(ids, app.world)];
        if (s5.length) store.dropPhotos(s5);
      });
      if (today() !== shownDay) {
        recompute();
        render();
      } else if (!typing && !document.querySelector(OVERLAY) && !document.querySelector(".tile.down")) render();
    };
    setInterval(tick, 6e4);
    document.addEventListener("visibilitychange", () => {
      if (!document.hidden) tick();
    });
    const pend = await store.getKv("pending");
    if (pend) {
      await store.setKv("pending", null);
      const what = pend.for === "card" ? `the card on ${pend.run}` : pend.for === "sheet" ? `the ${yardName(app.setup, pend.yard)} roster` : pend.for === "pps" ? "the PPS list" : pend.for === "dts" ? `today's DTS for ${app.world.dogs.get(pend.dog)?.name ?? "a dog"}` : `the face of ${app.world.dogs.get(pend.dog)?.name ?? "a dog"}`;
      toast(`The photo of ${what} did not finish.`, { action: ["Take again", async () => {
        if (pend.for === "face") {
          const id = await app.shoot(pend, "Face", cropFace);
          if (id) app.undo(await app.act({ kind: "face", dog: pend.dog, photo: id }), "Face saved", [id]);
        } else if (pend.for === "dts") {
          const id = await app.shoot(pend, "DTS");
          if (id) app.undo(await app.act({ kind: "dts", dog: pend.dog, day: app.world.day, photo: id }), "DTS saved", [id]);
        } else if (pend.for === "sheet") rosterPhoto(app, pend.yard);
        else if (pend.for === "pps") ppsPhoto(app);
        else runSheet(app, pend.run);
      }] });
    }
    if (navigator.storage?.persisted) {
      app.persisted = await navigator.storage.persisted();
      if (!app.persisted && navigator.storage.persist) app.persisted = await navigator.storage.persist();
    }
    if ("serviceWorker" in navigator && location.protocol !== "file:") {
      navigator.serviceWorker.register("sw.js").catch(() => {
      });
      navigator.serviceWorker.ready.then((r) => setTimeout(() => r.active?.postMessage("warm-ocr"), 3e3)).catch(() => {
      });
    }
    document.getElementById("ready").textContent = "";
  }
  start().catch((e) => {
    main.replaceChildren(h("p", { class: "warn" }, `Could not start: ${e?.message ?? e}`));
  });
})();
