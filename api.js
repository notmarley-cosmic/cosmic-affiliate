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
  const PERMS = ["view", "queue", "approve", "boost", "stats", "settings", "products", "banners", "users"];
  const PERM_LABELS = {
    view: "ดูและตรวจสอบ", queue: "ดูเจนโค้ด", approve: "อนุมัติ / ไม่อนุมัติ", boost: "กดยิงแล้ว", stats: "แก้ยอดขาย",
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
      const see = (p) => { if (!can[p] && !can.view) throw new Error("ไม่มีสิทธิ์ใช้ส่วนนี้ ติดต่อแอดมิน"); };
      const out = (() => {
        switch (action) {
          case "missions_list":
            see("settings");
            return { missions: (s.missions || []).slice().sort((a, b) => (a.sort || 0) - (b.sort || 0)) };
          case "mission_save": {
            need("settings");
            s.missions = s.missions || [];
            if (!String(b.title || "").trim()) throw new Error("กรุณาใส่ชื่อมิชชั่น");
            if (!(Number(b.target) > 0)) throw new Error("เป้าหมายต้องมากกว่า 0");
            const row = b.id ? s.missions.find((x) => x.id === b.id) : { id: uid() };
            Object.assign(row, { title: b.title, details: b.details || null, metric: ["boosted", "none"].includes(b.metric) ? b.metric : "submitted", target: Number(b.target), reward: b.reward || null, active: b.active !== false, sort: Number(b.sort) || 0, month: /^\d{4}-\d{2}$/.test(b.month || "") ? b.month : null });
            if (b.image_data) row.image_url = b.image_data; else if (b.remove_image) row.image_url = null;
            if (!b.id) s.missions.push(row);
            return { mission: row };
          }
          case "mission_delete":
            need("settings");
            s.missions = (s.missions || []).filter((x) => x.id !== b.id);
            return { ok: true };
          case "banners_list":
            see("banners");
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
            see("products");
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
            if (t && b.as === "team") t.last_seen_at = now();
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
            see("users");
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
            see("queue");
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
          case "admin_logs": {
            const t0 = Date.now(), ago = (m) => new Date(t0 - m * 60000).toISOString();
            return { days: b.days || 30, logs: [
              { actor_name: u.name, action: "login", label: "เข้าระบบ", detail: "ใช้งานได้", created_at: ago(1) },
              { actor_name: "น้องมิ้น (ตัวอย่าง)", action: "approve", label: "อนุมัติเจนโค้ด", detail: "@mintyglow · #5Ra9KcWp1Tz6", created_at: ago(95) },
              { actor_name: "น้องมิ้น (ตัวอย่าง)", action: "boost", label: "กดยิงแล้ว", detail: "@beautybyfon · #7Hy4LsQe8Vn2", created_at: ago(80) },
              { actor_name: "น้องมิ้น (ตัวอย่าง)", action: "login", label: "เข้าระบบ", detail: "ใช้งานได้", created_at: ago(120) },
              { actor_name: u.name, action: "team_update", label: "แก้สิทธิ์ผู้ใช้", detail: "น้องมิ้น (ตัวอย่าง) · ใช้งานได้ · สิทธิ์: queue, approve, boost", created_at: ago(1500) },
            ] };
          }
          case "tiktok_status": case "tiktok_sync": case "tiktok_disconnect": return { configured: false, has_auth_link: false, connected: false, shops: [] };
      case "tiktok_auth_url": throw new Error("โหมดทดลองเชื่อมต่อจริงไม่ได้");
      case "code_sales": {
            need("stats");
            const c = s.codes.find((x) => x.id === b.id);
            if (!c) throw new Error("ไม่พบเจนโค้ด");
            c.sales_before = b.sales_before ?? null; c.sales_after = b.sales_after ?? null;
            return { ok: true };
          }
          case "set_threshold": need("settings"); s.brand.ad_threshold = Number(b.value); return { ok: true, ad_threshold: s.brand.ad_threshold };
          case "set_theme": need("settings"); s.brand.theme = String(b.theme || "cosmic-neon"); return { ok: true, theme: s.brand.theme };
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

  // ---------- ธีม: สลับได้ทั้งระบบ แอดมินเลือกในเมนู "ธีม" ----------
  // p: [scheme, bg, card, card2, ink, muted, line, field, fieldBg, accent, accentInk, second, secondInk, glowRGB, secondRGB, btn1, btn2, onBtn, neonInk, bar1, bar2, logoInk]
  const T = (name, desc, p, o = {}) => {
    const [scheme, bg, card, card2, ink, muted, line, field, fieldBg, accent, accentInk, second, secondInk, glowRGB, secondRGB, btn1, btn2, onBtn, neonInk, bar1, bar2, logoInk] = p;
    const light = scheme === "light";
    const formal = !!o.formal;
    return { name, desc, scheme, group: o.group || (formal ? "erp" : "brand"), preview: [bg, accent, second, bar1], vars: {
      "--bg": bg, "--card": card, "--card-2": card2, "--ink": ink, "--muted": muted, "--line": line, "--field": field, "--field-bg": fieldBg,
      "--pink": accent, "--pink-deep": accent, "--pink-ink": accentInk, "--purple": second, "--purple-ink": secondInk,
      "--glow-rgb": glowRGB, "--purple-rgb": secondRGB, "--btn-1": btn1, "--btn-2": btn2, "--on-btn": onBtn, "--neon-ink": neonInk,
      "--bar-1": bar1, "--bar-2": bar2, "--logo-ink": logoInk,
      "--hl-rgb": light ? "0,0,0" : "255,255,255", "--shade-rgb": light ? "40,30,60" : "5,5,10",
      "--glass": light ? "rgba(255,255,255,.88)" : "rgba(20,16,40,.72)",
      "--shadow": light ? "0 6px 22px rgba(40,30,80,.10)" : "0 8px 28px rgba(0,0,0,.45)",
      "--glow": light ? `0 0 10px rgba(${glowRGB},.35)` : `0 0 6px rgba(${glowRGB},.9),0 0 18px rgba(${glowRGB},.6),0 0 36px rgba(${glowRGB},.35)`,
      "--logo-glow": light && logoInk === "#FFFFFF" ? "0 1px 8px rgba(0,0,0,.18)" : null,
      "--ok": light ? "#1F9D63" : "#6EE7A8", "--warn": light ? "#C27A12" : "#FFC27A", "--bad": light ? "#D64545" : "#FF8A8A",
      "--page-bg": o.page || null, "--over-bg": o.glass ? "transparent" : null, "--sheet-bg": o.sheet || null,
      "--blur": o.glass ? "blur(18px) saturate(160%)" : null, "--bar-border": o.barBorder || null,
      ...(formal ? { "--glow": "none", "--logo-glow": "none", "--deco": "none", "--tint": light ? ".05" : ".10", "--tint2": ".04",
        "--shadow": light ? "0 1px 2px rgba(16,24,40,.06),0 2px 8px rgba(16,24,40,.06)" : "0 2px 10px rgba(0,0,0,.35)" } : { "--deco": null, "--tint": null, "--tint2": null }),
    } };
  };
  const THEMES = {
    "cosmic-neon":     T("Cosmic Neon", "มืด ชมพูนีออน (ค่าเริ่มต้น)", ["dark", "#0B0C14", "#14151F", "#1B1C29", "#F4F1F8", "#A7A3B8", "#262738", "#36374B", "#0F1018", "#FF7AB6", "#FFA3CD", "#A88BFF", "#C4B2FF", "255,95,168", "168,139,255", "#FFEAF3", "#FFC4DD", "#4A0F2C", "#FFE3F0", "#1A1726", "#121019", "#FFE3F0"]),
    "cosmic-thailand": T("Cosmic Thailand", "ชมพูสลับฟ้า แบบเว็บไซต์แบรนด์", ["light", "#F3F9FF", "#FFFFFF", "#FFF0F6", "#1E2A44", "#6B7690", "#E3E8F2", "#D3DBE8", "#FFFFFF", "#FF4F96", "#E23D84", "#3FB4E8", "#1E95CC", "255,79,150", "63,180,232", "#FF86BB", "#FF4F96", "#FFFFFF", "#FF4F96", "#FF6FA8", "#FF5C9D", "#FFFFFF"]),
    "pee-puy":         T("พี่ปุ้ย Cosmic", "สดใส ชมพูคอรัล + เหลือง สายคอนเทนต์", ["light", "#FFF8EE", "#FFFFFF", "#FFF1E6", "#3A2430", "#8A6F78", "#F1E2D6", "#E8D3C4", "#FFFFFF", "#FF5A7A", "#E8445F", "#FFB321", "#D48C00", "255,90,122", "255,179,33", "#FF8FA3", "#FF5A7A", "#FFFFFF", "#FF5A7A", "#FF6F8E", "#FF8A65", "#FFFFFF"]),
    "snow-toner":      T("Snow Toner", "ฟ้าหิมะ สว่าง สะอาดตา", ["light", "#F1F8FF", "#FFFFFF", "#EAF4FF", "#17324D", "#5F7A94", "#DDEAF6", "#C9DCEE", "#FFFFFF", "#3E9EFF", "#1F7FE0", "#8AD2FF", "#3A9ED6", "62,158,255", "138,210,255", "#8CCBFF", "#3E9EFF", "#FFFFFF", "#1F7FE0", "#4AA8FF", "#79C2FF", "#FFFFFF"]),
    "strawberry-milk": T("Strawberry Milk", "ชมพูนม หวานละมุน", ["light", "#FFF6F8", "#FFFFFF", "#FFEEF2", "#3B1F2A", "#8C6A76", "#F6E0E6", "#ECCAD4", "#FFFFFF", "#F0507A", "#D63A63", "#FF9DB5", "#E06A8A", "240,80,122", "255,157,181", "#FFB3C6", "#F0507A", "#FFFFFF", "#D63A63", "#FFE1E9", "#FFD0DC", "#D6336C"]),
    "green-tea":       T("Green Tea", "เขียวชาเขียว สดชื่น", ["light", "#F5FAF2", "#FFFFFF", "#EEF6E8", "#1F3322", "#667A68", "#DDE9D6", "#C9DBBF", "#FFFFFF", "#4E9A5B", "#3A7F47", "#A8D08D", "#6E9E52", "78,154,91", "168,208,141", "#8CCB95", "#4E9A5B", "#FFFFFF", "#3A7F47", "#5FAE6B", "#4E9A5B", "#FFFFFF"]),
    "turmeric-gold":   T("Turmeric Gold", "มืด ทองขมิ้น หรูหรา", ["dark", "#120E08", "#1C160E", "#251D12", "#FBF3E4", "#B5A68C", "#33291B", "#4A3C27", "#15110A", "#FFB547", "#FFD08A", "#FF8A3D", "#FFB27F", "255,181,71", "255,138,61", "#FFE7BF", "#FFC46B", "#3A2300", "#FFE7BF", "#211A10", "#16110A", "#FFE7BF"]),
    "midnight-violet": T("Midnight Violet", "มืด ม่วงเข้ม + ฟ้า", ["dark", "#0C0A1A", "#151229", "#1D1935", "#F2EFFF", "#A49FC2", "#2A2545", "#3B3560", "#0E0C1E", "#A879FF", "#C9AEFF", "#6FD3FF", "#A6E6FF", "168,121,255", "111,211,255", "#E7DCFF", "#BFA2FF", "#26104D", "#E7DCFF", "#1A1533", "#110E22", "#E7DCFF"]),
    "sakura-night":    T("Sakura Night", "มืด ชมพูซากุระ นุ่มนวล", ["dark", "#140A10", "#1E1018", "#281520", "#FFF0F5", "#BFA0AE", "#3A2030", "#4E2C40", "#170C12", "#FF8FB8", "#FFC0D6", "#FFC6D9", "#FFE0EA", "255,143,184", "255,198,217", "#FFE6EF", "#FFB5CF", "#4A1027", "#FFE6EF", "#22121B", "#180C13", "#FFE6EF"]),
    "ocean-sky":       T("Ocean Sky", "มืด น้ำเงินทะเล ฟ้าสว่าง", ["dark", "#061222", "#0D1B30", "#13243D", "#EAF6FF", "#93A9C2", "#1E3150", "#2B4468", "#08162A", "#3FC8FF", "#8ADFFF", "#6E8BFF", "#A9B9FF", "63,200,255", "110,139,255", "#D6F4FF", "#7FDBFF", "#062033", "#D6F4FF", "#0F2038", "#091629", "#D6F4FF"]),
    "rose-gold":       T("Rose Gold", "ครีมโรสโกลด์ หรูแบบมินิมอล", ["light", "#FBF5F1", "#FFFFFF", "#F7ECE6", "#3A2723", "#8C7670", "#EEDFD8", "#E2CEC5", "#FFFFFF", "#C9776B", "#A95C51", "#E0A98F", "#B97F66", "201,119,107", "224,169,143", "#EBC0B3", "#C9776B", "#FFFFFF", "#A95C51", "#2B1D1A", "#3A2723", "#F3D2C1"]),
    "mono-lux":        T("Mono Lux", "ขาวดำ มินิมอล", ["dark", "#0A0A0A", "#151515", "#1E1E1E", "#F5F5F5", "#A3A3A3", "#2A2A2A", "#3C3C3C", "#0E0E0E", "#EDEDED", "#FFFFFF", "#9A9A9A", "#CFCFCF", "255,255,255", "180,180,180", "#FFFFFF", "#D9D9D9", "#111111", "#FFFFFF", "#161616", "#0E0E0E", "#FFFFFF"]),
    // ---- แอปมือถือสมัยใหม่ (10 แบบ) ----
    "app-ios-light": T("iOS Light", "ขาวสะอาด ฟ้าระบบ เรียบแบบ iPhone", ["light", "#F2F2F7", "#FFFFFF", "#F2F2F7", "#1C1C1E", "#8A8A8E", "#E5E5EA", "#D1D1D6", "#FFFFFF", "#007AFF", "#0062CC", "#34C759", "#34C759", "142,142,147", "52,199,89", "#1A8CFF", "#007AFF", "#FFFFFF", "#1C1C1E", "rgba(255,255,255,.82)", "rgba(255,255,255,.82)", "#1C1C1E"], {"formal": true, "group": "app", "barBorder": "transparent"}),
    "app-ios-dark": T("iOS Dark", "ดำสนิท ฟ้าสว่าง แบบโหมดมืดมือถือ", ["dark", "#000000", "#1C1C1E", "#2C2C2E", "#FFFFFF", "#8E8E93", "#2C2C2E", "#3A3A3C", "#1C1C1E", "#0A84FF", "#64B5FF", "#30D158", "#30D158", "0,0,0", "48,209,88", "#2E96FF", "#0A84FF", "#FFFFFF", "#FFFFFF", "rgba(28,28,30,.82)", "rgba(28,28,30,.82)", "#FFFFFF"], {"formal": true, "group": "app", "barBorder": "transparent"}),
    "app-glass-pink": T("Glass Pink", "กระจกฝ้า ไล่ชมพูลาเวนเดอร์", ["light", "#FBEAF4", "rgba(255,255,255,.55)", "rgba(255,255,255,.45)", "#2B1630", "#7D6683", "rgba(255,255,255,.7)", "rgba(160,120,170,.35)", "rgba(255,255,255,.7)", "#FF4F9A", "#E0337F", "#9B7BFF", "#9B7BFF", "200,120,170", "155,123,255", "#FF7AB6", "#FF4F9A", "#FFFFFF", "#2B1630", "rgba(255,255,255,.45)", "rgba(255,255,255,.35)", "#2B1630"], {"formal": true, "group": "app", "barBorder": "transparent", "page": "linear-gradient(160deg,#FFD6E8 0%,#F5D9FF 50%,#D9E4FF 100%)", "glass": true, "sheet": "#FFF4FA"}),
    "app-glass-aurora": T("Glass Aurora", "กระจกฝ้ามืด แสงออโรร่าม่วงฟ้า", ["dark", "#0B0B1A", "rgba(255,255,255,.08)", "rgba(255,255,255,.06)", "#F5F3FF", "#B9B3D6", "rgba(255,255,255,.14)", "rgba(255,255,255,.22)", "rgba(255,255,255,.08)", "#A78BFA", "#C4B5FD", "#22D3EE", "#22D3EE", "0,0,0", "34,211,238", "#C4B5FD", "#8B5CF6", "#FFFFFF", "#FFFFFF", "rgba(15,12,35,.45)", "rgba(15,12,35,.35)", "#FFFFFF"], {"formal": true, "group": "app", "barBorder": "transparent", "page": "radial-gradient(600px 500px at 0% 0%,#5B21B6 0%,transparent 60%),radial-gradient(600px 500px at 100% 30%,#0E7490 0%,transparent 60%),radial-gradient(600px 500px at 30% 100%,#9D174D 0%,transparent 60%),#0B0B1A", "glass": true, "sheet": "#17142B"}),
    "app-pastel-candy": T("Pastel Candy", "พาสเทลหวาน พีช ชมพู ม่วงอ่อน", ["light", "#FFEDE6", "rgba(255,255,255,.7)", "rgba(255,255,255,.55)", "#3A2440", "#86708C", "rgba(255,255,255,.8)", "rgba(180,140,190,.35)", "rgba(255,255,255,.85)", "#F472B6", "#DB2777", "#A78BFA", "#A78BFA", "220,150,190", "167,139,250", "#F9A8D4", "#F472B6", "#FFFFFF", "#3A2440", "rgba(255,255,255,.55)", "rgba(255,255,255,.45)", "#3A2440"], {"formal": true, "group": "app", "barBorder": "transparent", "page": "linear-gradient(170deg,#FFE5D9 0%,#FFD6E7 45%,#E7DDFF 100%)", "glass": true, "sheet": "#FFF6FA"}),
    "app-mint-soda": T("Mint Soda", "มินต์โซดา ไล่เขียวฟ้า สดชื่น", ["light", "#E3FAF1", "rgba(255,255,255,.62)", "rgba(255,255,255,.5)", "#0F2E2A", "#5B7C76", "rgba(255,255,255,.8)", "rgba(110,170,160,.35)", "rgba(255,255,255,.8)", "#10B981", "#059669", "#38BDF8", "#38BDF8", "110,170,160", "56,189,248", "#34D399", "#10B981", "#FFFFFF", "#0F2E2A", "rgba(255,255,255,.5)", "rgba(255,255,255,.4)", "#0F2E2A"], {"formal": true, "group": "app", "barBorder": "transparent", "page": "linear-gradient(165deg,#D1FAE5 0%,#CCFBF1 45%,#DBEAFE 100%)", "glass": true, "sheet": "#F3FDF9"}),
    "app-sunset": T("Sunset Gradient", "ไล่สีพระอาทิตย์ตก ส้ม ชมพู", ["light", "#FFEAE0", "rgba(255,255,255,.62)", "rgba(255,255,255,.5)", "#3B1D14", "#8A6458", "rgba(255,255,255,.8)", "rgba(200,130,110,.35)", "rgba(255,255,255,.82)", "#F97316", "#EA580C", "#EC4899", "#EC4899", "210,140,120", "236,72,153", "#FB923C", "#F43F5E", "#FFFFFF", "#3B1D14", "rgba(255,255,255,.5)", "rgba(255,255,255,.4)", "#3B1D14"], {"formal": true, "group": "app", "barBorder": "transparent", "page": "linear-gradient(170deg,#FFEDD5 0%,#FECDD3 55%,#FBCFE8 100%)", "glass": true, "sheet": "#FFF7F2"}),
    "app-ocean-glass": T("Ocean Glass", "กระจกฝ้า ไล่ฟ้าน้ำทะเล", ["light", "#E3F0FD", "rgba(255,255,255,.6)", "rgba(255,255,255,.48)", "#0C2340", "#5A7391", "rgba(255,255,255,.8)", "rgba(110,150,200,.35)", "rgba(255,255,255,.82)", "#0EA5E9", "#0284C7", "#6366F1", "#6366F1", "110,150,200", "99,102,241", "#38BDF8", "#0EA5E9", "#FFFFFF", "#0C2340", "rgba(255,255,255,.5)", "rgba(255,255,255,.4)", "#0C2340"], {"formal": true, "group": "app", "barBorder": "transparent", "page": "linear-gradient(165deg,#DBEAFE 0%,#E0F2FE 45%,#CFFAFE 100%)", "glass": true, "sheet": "#F4FAFF"}),
    "app-soft-ui": T("Soft UI", "นุ่มนวล ปุ่มนูนแบบ Soft UI", ["light", "#E9EDF3", "#EEF1F6", "#E4E8EF", "#2D3748", "#718096", "#DDE2EA", "#CDD3DD", "#F2F4F8", "#6366F1", "#4F46E5", "#EC4899", "#EC4899", "163,177,198", "236,72,153", "#818CF8", "#6366F1", "#FFFFFF", "#2D3748", "#EEF1F6", "#E9EDF3", "#2D3748"], {"formal": true, "group": "app", "barBorder": "transparent"}),
    "app-material": T("Material You", "โทนนุ่มแบบ Android สมัยใหม่", ["light", "#FEF7FF", "#F7F2FA", "#ECE6F0", "#1D1B20", "#625B71", "#E7E0EC", "#CAC4D0", "#FFFFFF", "#6750A4", "#4F378B", "#7D5260", "#7D5260", "103,80,164", "125,82,96", "#7F67BE", "#6750A4", "#FFFFFF", "#1D1B20", "#F3EDF7", "#ECE6F0", "#1D1B20"], {"formal": true, "group": "app", "barBorder": "transparent"}),
  };
  function applyTheme(id) {
    const t = THEMES[id] || THEMES["cosmic-neon"]; const st = document.documentElement.style;
    for (const [k, v] of Object.entries(t.vars)) v == null ? st.removeProperty(k) : st.setProperty(k, v);
    st.colorScheme = t.scheme; document.documentElement.dataset.theme = id in THEMES ? id : "cosmic-neon";
    try { localStorage.setItem("cosmic_theme", document.documentElement.dataset.theme); } catch (_) {}
  }
  try { const saved = localStorage.getItem("cosmic_theme"); if (saved) applyTheme(saved); } catch (_) {}

  window.App = { DEMO, LIFF_ID: CFG.LIFF_ID, brandBar, logo, init, call, Demo, esc, when, STATUS, PERMS, PERM_LABELS, THEMES, applyTheme };
})();
