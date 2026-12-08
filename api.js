// ตัวเชื่อม LINE (LIFF) + API ใช้ร่วมกันทั้งหน้าครีเอเตอร์และหน้าทีม
(function () {
  const CFG = window.APP_CONFIG || {};
  const DEMO = !CFG.LIFF_ID || !CFG.API_URL;
  let idToken = null;

  async function init(demoUser) {
    if (DEMO) return { demo: true, user: demoUser };
    await liff.init({ liffId: CFG.LIFF_ID });
    if (!liff.isLoggedIn()) {
      liff.login({ redirectUri: location.href });
      return new Promise(() => {}); // กำลังไปหน้า LINE Login
    }
    idToken = liff.getIDToken();
    return { demo: false };
  }

  async function call(action, payload = {}) {
    if (DEMO) return Demo.handle(action, payload);
    const res = await fetch(CFG.API_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action, idToken, ...payload }),
    });
    const data = await res.json().catch(() => ({ error: "เชื่อมต่อไม่ได้" }));
    if (res.status === 401) { // token หมดอายุ ให้ล็อกอินใหม่
      liff.logout(); liff.login({ redirectUri: location.href });
      return new Promise(() => {});
    }
    if (!res.ok) throw new Error(data.error || "เกิดข้อผิดพลาด");
    return data;
  }

  // ---------- สิทธิ์ ----------
  const PERMS = ["queue", "approve", "boost", "stats", "settings", "products", "banners", "users"];
  const PERM_LABELS = {
    queue: "ดูเจนโค้ด", approve: "อนุมัติ / ไม่อนุมัติ", boost: "กดยิงแล้ว", stats: "แก้ยอดช่อง (ออเดอร์/GMV)",
    settings: "ตั้งค่าเกณฑ์ผ่าน", products: "จัดการสินค้า", banners: "จัดการแบนเนอร์", users: "จัดการผู้ใช้",
  };
  const canOf = (t) => Object.fromEntries(PERMS.map((p) => [p, !!t && t.status === "active" && (t.is_owner || !!(t.perms || {})[p])]));

  // ---------- โหมดทดลอง: จำลองฐานข้อมูลในเบราว์เซอร์ ----------
  const KEY = "aff_demo_v1";
  let mem = null;
  const now = () => new Date().toISOString();
  const ago = (h) => new Date(Date.now() - h * 3600000).toISOString();
  const uid = () => Math.random().toString(36).slice(2, 10);

  function seed() {
    const products = [
      { id: "p1", name: "[สินค้า A]", active: true, sort: 1, commission_pct: 15, price: 199, selling_points: "จุดขายข้อ 1\nจุดขายข้อ 2", notes: "ห้ามอ้างว่ารักษาโรค", product_url: "" },
      { id: "p2", name: "[สินค้า B]", active: true, sort: 2 }, { id: "p3", name: "[สินค้า C]", active: true, sort: 3 },
    ];
    const creators = [
      ["c1", "@mintyglow", "สกินแคร์", 42, 38450], ["c2", "@beautybyfon", "บิวตี้", 18, 14320],
      ["c3", "@ploy_review", "รีวิวทั่วไป", 5, 3980], ["c4", "@skin_tum", "สกินแคร์", 1, 590],
    ].map(([id, h, cat, o, g]) => ({ id, line_user_id: "U_" + id, tiktok_handle: h, category: cat, line_name: h.slice(1), orders_30d: o, gmv_30d: g }));
    const codes = [
      ["c1", "#5Ra9KcWp1Tz6", "p1", 3, "https://www.tiktok.com/@mintyglow/video/1"], ["c2", "#7Hy4LsQe8Vn2", "p2", 27],
      ["c3", "#3Kx6BnMa2Pd8", "p3", 1.5], ["c4", "#1Mp8HdGy4Sx0", "p1", 30],
    ].map(([c, code, p, h, clip]) => ({ id: uid(), creator_id: c, product_id: p, code, clip_url: clip || null, status: "pending", submitted_at: ago(h) }));
    const team = [{ id: "t_seed", line_user_id: "U_seed_staff", name: "น้องมิ้น (ตัวอย่าง)", line_picture: "", status: "pending", is_owner: false, perms: {}, created_at: ago(1) }];
    return { brand: { name: "Cosmic Ultraskin", ad_threshold: 3 }, products, creators, team, codes, banners: [],
      missions: [{ id: "m1", title: "ส่งเจนโค้ดครบ 30 คลิปในเดือนนี้", metric: "submitted", target: 30, reward: "รับค่าคอมพิเศษ +2%", active: true, sort: 1 },
                 { id: "m2", title: "ได้ยิงแอด 10 คลิป", metric: "boosted", target: 10, reward: "สินค้าฟรี 1 ชุด", active: true, sort: 2 }] };
  }
  function load() {
    if (mem) return mem;
    try { mem = JSON.parse(localStorage.getItem(KEY)) || seed(); } catch (e) { mem = seed(); }
    return mem;
  }
  function save() { try { localStorage.setItem(KEY, JSON.stringify(mem)); } catch (e) {} }

  const Demo = {
    // โหมดทดลอง: ใส่ ?demo_user=ชื่อ ท้ายลิงก์ เพื่อจำลองเป็นอีกคน
    user: (() => { const n = new URLSearchParams(location.search).get("demo_user"); return n ? { sub: "U_" + n, name: n, picture: "" } : { sub: "U_demo_me", name: "ผู้ทดลอง", picture: "" }; })(),
    reset() { try { localStorage.removeItem(KEY); } catch (e) {} mem = null; },
    async handle(action, b) {
      const s = load(), u = Demo.user;
      const me = s.creators.find((c) => c.line_user_id === u.sub) || null;
      const team = s.team.find((t) => t.line_user_id === u.sub) || null;
      const prod = (id) => s.products.find((p) => p.id === id);
      const cre = (id) => s.creators.find((c) => c.id === id);
      const can = canOf(team);
      const need = (p) => { if (!can[p]) throw new Error("ไม่มีสิทธิ์ใช้ส่วนนี้ ติดต่อแอดมิน"); };
      const out = (() => {
        switch (action) {
          case "missions_list":
            need("settings");
            return { missions: (s.missions || []).slice().sort((a, b) => (a.sort || 0) - (b.sort || 0)) };
          case "mission_save": {
            need("settings");
            s.missions = s.missions || [];
            if (!String(b.title || "").trim()) throw new Error("กรุณาใส่ชื่อมิชชั่น");
            if (!(Number(b.target) > 0)) throw new Error("เป้าหมายต้องมากกว่า 0");
            const row = b.id ? s.missions.find((x) => x.id === b.id) : { id: uid() };
            Object.assign(row, { title: b.title, metric: b.metric === "boosted" ? "boosted" : "submitted", target: Number(b.target), reward: b.reward || null, active: b.active !== false, sort: Number(b.sort) || 0, month: /^\d{4}-\d{2}$/.test(b.month || "") ? b.month : null });
            if (b.image_data) row.image_url = b.image_data; else if (b.remove_image) row.image_url = null;
            if (!b.id) s.missions.push(row);
            return { mission: row };
          }
          case "mission_delete":
            need("settings");
            s.missions = (s.missions || []).filter((x) => x.id !== b.id);
            return { ok: true };
          case "banners_list":
            need("banners");
            return { banners: (s.banners || []).slice().sort((a, b) => (a.sort || 0) - (b.sort || 0)) };
          case "banner_save": {
            need("banners");
            s.banners = s.banners || [];
            const row = b.id ? s.banners.find((x) => x.id === b.id) : { id: uid() };
            if (!b.id && !b.image_data && !b.image_import_url) throw new Error("กรุณาอัปรูปแบนเนอร์");
            Object.assign(row, { title: b.title || null, link_url: b.link_url || null, active: b.active !== false, sort: Number(b.sort) || 0 });
            if (b.image_data) row.image_url = b.image_data; else if (b.image_import_url) row.image_url = b.image_import_url;
            if (!b.id) s.banners.push(row);
            return { banner: row };
          }
          case "banner_delete":
            need("banners");
            s.banners = (s.banners || []).filter((x) => x.id !== b.id);
            return { ok: true };
          case "products_list":
            need("products");
            return { products: s.products.slice().sort((a, b) => (a.sort || 0) - (b.sort || 0)) };
          case "product_save": {
            need("products");
            const name = String(b.name || "").trim();
            if (!name) throw new Error("กรุณาใส่ชื่อสินค้า");
            const n = (v) => (v === "" || v == null ? null : Number(v));
            const row = b.id ? s.products.find((p) => p.id === b.id) : { id: uid() };
            Object.assign(row, { name, price: n(b.price), commission_pct: n(b.commission_pct), selling_points: b.selling_points || null, notes: b.notes || null, product_url: b.product_url || null, active: b.active !== false, sort: n(b.sort) || 0 });
            if (b.image_data) row.image_url = b.image_data; else if (b.remove_image) row.image_url = null;
            if (!b.id) s.products.push(row);
            return { product: row };
          }
          case "me": {
            let creator = me;
            let t = team;
            if (b.as === "team" && !t) {
              const first = !s.team.some((x) => x.is_owner);
              t = { id: uid(), line_user_id: u.sub, name: u.name, line_picture: "", is_owner: first, status: first ? "active" : "pending", perms: first ? Object.fromEntries(PERMS.map((p) => [p, true])) : {}, created_at: now() };
              s.team.push(t);
            }
            if (!creator && b.as === "creator") {
              creator = { id: uid(), line_user_id: u.sub, line_name: u.name, tiktok_handle: null, orders_30d: null, gmv_30d: null };
              s.creators.push(creator);
            }
            const bySort = (a, b) => (a.sort || 0) - (b.sort || 0);
            return { user: u, brand: s.brand, creator,
              products: s.products.filter((p) => p.active !== false).sort(bySort).map(({ price, ...p }) => p),
              banners: (s.banners || []).filter((x) => x.active !== false).sort(bySort),
              missions: (s.missions || []).filter((x) => x.active !== false).sort(bySort), team: t && { id: t.id, name: t.name, status: t.status, is_owner: t.is_owner }, can: canOf(t) };
          }
          case "register": {
            const h = String(b.tiktok_handle || "").trim();
            if (!h) throw new Error("กรุณากรอกชื่อช่อง TikTok");
            const row = me || { id: uid(), line_user_id: u.sub, orders_30d: null, gmv_30d: null };
            Object.assign(row, { tiktok_handle: h[0] === "@" ? h : "@" + h, category: b.category || null, contact: b.contact || null, line_name: u.name });
            if (!me) s.creators.push(row);
            return { creator: row };
          }
          case "submit": {
            if (!me) throw new Error("ยังไม่ได้ลงทะเบียน");
            const raw = b.items || (b.codes || []).map((code) => ({ code, product_id: b.product_id }));
            const prodOf = new Map();
            const clipOf = new Map();
            raw.forEach((it) => { const c = String(it.code || "").trim(); if (c && !prodOf.has(c)) { prodOf.set(c, it.product_id); clipOf.set(c, it.clip_url || null); } });
            const codes = [...prodOf.keys()];
            if (!codes.length) throw new Error("ยังไม่ได้วางเจนโค้ด");
            const dup = codes.filter((c) => s.codes.some((x) => x.code === c));
            codes.filter((c) => !dup.includes(c)).forEach((code) =>
              s.codes.push({ id: uid(), creator_id: me.id, product_id: prodOf.get(code), clip_url: clipOf.get(code), code, status: "pending", submitted_at: now() }));
            return { added: codes.length - dup.length, duplicates: dup };
          }
          case "my_codes":
            return { codes: s.codes.filter((c) => me && c.creator_id === me.id)
              .sort((a, b) => b.submitted_at.localeCompare(a.submitted_at))
              .map((c) => ({ ...c, products: prod(c.product_id) })) };
          case "team_list":
            need("users");
            return { members: s.team.slice().sort((a, b) => a.created_at.localeCompare(b.created_at)), perms: PERMS };
          case "team_update": {
            need("users");
            const tg = s.team.find((x) => x.id === b.id);
            if (!tg) throw new Error("ไม่พบพนักงาน");
            if (tg.is_owner) throw new Error("แก้สิทธิ์เจ้าของระบบไม่ได้");
            if (tg.id === team.id) throw new Error("แก้สิทธิ์ตัวเองไม่ได้");
            const perms = Object.fromEntries(PERMS.map((p) => [p, !!(b.perms || {})[p]]));
            if (!team.is_owner) perms.users = !!(tg.perms || {}).users;
            tg.perms = perms; tg.status = b.status || tg.status;
            return { ok: true };
          }
          case "queue":
            need("queue");
            return { ad_threshold: s.brand.ad_threshold, codes: s.codes.map((c) => ({ ...c, ad_budget: can.money ? c.ad_budget : null, products: prod(c.product_id), creators: cre(c.creator_id) }))
              .sort((a, b) => b.submitted_at.localeCompare(a.submitted_at)) };
          case "approve": case "reject": case "boost": {
            need(action === "boost" ? "boost" : "approve");
            const c = s.codes.find((x) => x.id === b.id);
            if (!c) throw new Error("ไม่พบเจนโค้ด");
            if (action === "approve") { c.status = "approved"; c.decided_at = now(); }
            if (action === "reject") { c.status = "rejected"; c.reject_reason = b.reason; c.decided_at = now(); }
            if (action === "boost") { c.status = "boosted"; c.boosted_at = now(); }
            return { ok: true, notified: false };
          }
          case "set_stats": {
            need("stats");
            const c = cre(b.creator_id);
            if (c) { c.orders_30d = b.orders_30d === "" ? null : Number(b.orders_30d); c.gmv_30d = b.gmv_30d === "" ? null : Number(b.gmv_30d); }
            return { ok: true };
          }
          case "set_threshold": need("settings"); s.brand.ad_threshold = Number(b.value); return { ok: true, ad_threshold: s.brand.ad_threshold };
        }
        throw new Error("unknown action");
      })();
      save();
      return JSON.parse(JSON.stringify(out));
    },
  };

  // ---------- ตัวช่วยเล็กๆ ----------
  const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  function when(iso) {
    if (!iso) return "";
    const d = new Date(iso), t = new Date();
    const hm = d.toLocaleTimeString("th-TH", { hour: "2-digit", minute: "2-digit" });
    const day = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
    const diff = Math.round((day(t) - day(d)) / 86400000);
    if (diff === 0) return "วันนี้ " + hm;
    if (diff === 1) return "เมื่อวาน " + hm;
    return d.toLocaleDateString("th-TH", { day: "numeric", month: "short" }) + " " + hm;
  }
  const STATUS = {
    pending: ["รอพิจารณา", "s-pending"], approved: ["อนุมัติแล้ว", "s-approved"],
    boosted: ["ยิงแอดแล้ว", "s-boosted"], rejected: ["ไม่อนุมัติ", "s-rejected"], expired: ["หมดอายุ", "s-expired"],
  };

  // โลโก้ META COSMIC แบบนีออน (เป็นตัวอักษร ไม่ต้องโหลดรูป)
  const SPARK = `<svg class="spark" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 0c.6 5.6 3.4 9 12 12-8.6 3-11.4 6.4-12 12-.6-5.6-3.4-9-12-12 8.6-3 11.4-6.4 12-12z"/></svg>`;
  const logo = (sm) => `<span class="logo${sm ? " sm" : ""}" role="img" aria-label="Meta Cosmic"><span class="cosmic">COSMIC${SPARK}</span><span class="tag"><span>BEAUTY</span><span>CONFIDENCE</span><span>YOU</span></span></span>`;
  const brandBar = (inner = "") => `<header class="brandbar">${logo()}${inner}</header>`;

  window.App = { DEMO, LIFF_ID: CFG.LIFF_ID, brandBar, logo, init, call, Demo, esc, when, STATUS, PERMS, PERM_LABELS };
})();
