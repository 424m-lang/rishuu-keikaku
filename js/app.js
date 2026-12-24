/* 履修計画・卒業要件チェッカー 画面（ビルド不要・データはブラウザの localStorage に保存） */
(function () {
  'use strict';

  const C = window.KUT_CATALOG;
  const L = window.KUT_LOGIC;
  const STORE_KEY = 'kut-rishuu-keikaku/r7-di/v1';
  // 以前の版（令和6年度入学向けとして作っていた版）の保存キー。新しいキーに何も無いときだけ読み込んで引き継ぐ
  const LEGACY_STORE_KEYS = ['kut-rishuu-keikaku/r6-di/v1'];
  const GRADE_KEYS = ['AA', 'A', 'B', 'C', 'F', 'T', 'I', 'W'];
  const EXPECT_KEYS = ['AA', 'A', 'B', 'C', 'F'];
  const STATUS_LABEL = { graded: '履修済み', enrolled: '履修中', planned: '履修予定' };
  const STATE_BADGE = {
    earned: ['done', '修得済み'], enrolled: ['enrolled', '履修中'], planned: ['planned', '履修予定'],
    failed: ['short', '不合格'], dup: ['none', '重複'], none: ['none', '未履修']
  };
  const REQ_BADGE = {
    done: ['done', '充足'], enrolled: ['enrolled', '履修中の科目で充足'], planned: ['planned', '予定どおりなら充足'], short: ['short', '不足']
  };
  const MARK_LABEL = { o: '○', r: '○※', s: '○★' };
  const GRAD_MODE_LABEL = { '4': '4年で卒業', '3.5': '3年次半卒業', '3': '3年次卒業' };
  const TERM_LABEL = (t) => (t === 'その他' ? '未定' : (C.LEGACY_TERMS[t] || t));
  /** 時期の選択肢。以前の版の「集中」が入っている科目では、その値も選択肢に残す */
  const termOptions = (cur) => C.TERMS.concat(C.LEGACY_TERMS[cur] ? [cur] : []).map((t) => [t, TERM_LABEL(t)]);
  const TABS = ['dashboard', 'add', 'list', 'plan', 'major', 'gpa', 'settings'];

  const $ = (sel, el) => (el || document).querySelector(sel);
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  const fmt = (v, d) => (v == null || !isFinite(v) ? '—' : Number(v).toFixed(d == null ? 2 : d));
  const newUid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  const clampYear = (y) => Math.min(6, Math.max(1, Math.round(Number(y) || 1)));

  // ===================== 保存・読み込み =====================
  function defaultState() {
    return { version: 1, settings: { major: '', subMajor: '', gradMode: '4', gradSchool: false, currentYear: '' }, courses: [] };
  }
  /** 時期の値を読み込む（以前の版の「前期・後期」は「1学期・2学期」に読み替え、「集中」はそのまま残す） */
  function termOf(t) {
    const v = C.TERM_ALIASES[t] || t;
    return C.TERMS.indexOf(v) >= 0 || C.LEGACY_TERMS[v] ? v : 'その他';
  }
  function normalizeCourse(c) {
    // 授業科目表にある科目は、区分・単位数・開講元・卒業要件外かどうかを常に授業科目表の値で読み直す
    const cc = C.byId(c.catalogId);
    const catKey = cc ? cc.cat : (C.CATEGORIES[c.cat] ? c.cat : 'other');
    const subs = C.CATEGORIES[catKey].subs;
    return {
      uid: String(c.uid || newUid()),
      catalogId: cc ? cc.id : null,
      name: cc ? cc.name : String(c.name || '').slice(0, 120),
      credits: cc ? cc.credits : Math.max(0, Math.min(20, Number(c.credits != null ? c.credits : 2) || 0)),
      cat: catKey,
      sub: cc ? cc.sub : (subs[c.sub] ? c.sub : Object.keys(subs)[0]),
      year: clampYear(c.year),
      term: termOf(c.term),
      status: STATUS_LABEL[c.status] ? c.status : 'planned',
      grade: c.status === 'graded' && GRADE_KEYS.indexOf(c.grade) >= 0 ? c.grade : '',
      expectedGrade: EXPECT_KEYS.indexOf(c.expectedGrade) >= 0 ? c.expectedGrade : '',
      source: cc ? cc.source : (C.SOURCES[c.source] ? c.source : 'kut'),
      outside: cc ? cc.outside : !!c.outside,
      gpaExclude: !!c.gpaExclude,
      memo: String(c.memo || '').slice(0, 300)
    };
  }
  function sanitize(s) {
    const d = defaultState();
    if (!s || typeof s !== 'object') return d;
    const st = s.settings || {};
    d.settings.major = C.MAJORS[st.major] || st.major === L.NO_MAJOR ? st.major : '';
    d.settings.subMajor = C.MAJORS[st.subMajor] && !L.skipsMajor(st) ? st.subMajor : ''; // 副専攻は専攻修了が前提
    d.settings.gradMode = ['4', '3', '3.5'].indexOf(String(st.gradMode)) >= 0 ? String(st.gradMode) : '4';
    d.settings.gradSchool = !!st.gradSchool;
    d.settings.currentYear = st.currentYear ? String(clampYear(st.currentYear)) : '';
    d.courses = Array.isArray(s.courses) ? s.courses.filter((c) => c && (c.name || c.catalogId)).map(normalizeCourse) : [];
    return d;
  }
  function load() {
    try {
      let raw = localStorage.getItem(STORE_KEY);
      if (!raw) {
        // 以前の版のデータを引き継ぐ（元のデータは消さずに残す）
        const old = LEGACY_STORE_KEYS.map((k) => localStorage.getItem(k)).find((v) => v);
        if (old) { raw = old; localStorage.setItem(STORE_KEY, old); }
      }
      return raw ? sanitize(JSON.parse(raw)) : defaultState();
    } catch (e) {
      return defaultState();
    }
  }
  function save() {
    try { localStorage.setItem(STORE_KEY, JSON.stringify(state)); } catch (e) { toast('ブラウザへの保存に失敗しました。「設定・データ」から書き出して保管してください。'); }
  }

  let state = load();
  const ui = {
    tab: 'dashboard',
    search: '', catFilter: 'all', markFilter: 'all', hideTaken: false,
    addRow: {}, // 授業科目表の行ごとに変えた「追加する内容」（学年・時期・状態・成績）
    listYear: 'all', listStatus: 'all',
    targetGpa: '3.0', remCredits: ''
  };
  let R = null;

  // ===================== 共通の部品 =====================
  function toast(msg) {
    const t = document.createElement('div');
    t.className = 'toast';
    t.setAttribute('role', 'status');
    t.textContent = msg;
    document.body.appendChild(t);
    setTimeout(() => t.remove(), 2600);
  }
  function badge(kind, text) { return '<span class="status status--' + kind + '">' + esc(text) + '</span>'; }
  const SUB_SHORT = {
    'jinbun.kyouyou': '人文社会・教養', 'jinbun.eigo': '人文社会・英語', 'jinbun.jinzai': '人文社会・人材育成',
    'shizen.kyouyou': '自然科学・教養', 'shizen.suugaku': '自然科学・数学', 'shizen.jouhou': '自然科学・情報処理',
    'kougaku.kougaku': '工学系共通', 'senmon.kiso': '専門基礎', 'senmon.hatten': '専門発展', 'senmon.ryouiki': '専攻領域',
    'tagakugun.tagakugun': '他学群専門', 'other.other': 'その他'
  };
  function catTag(cat, sub) {
    const key = C.CATEGORIES[cat] ? cat : 'other';
    const label = SUB_SHORT[key + '.' + sub] || C.CATEGORIES[key].short;
    return '<span class="cat-tag"><span class="cat-dot cat-dot--' + esc(key) + '"></span>' + esc(label) + '</span>';
  }
  function markCell(m) { return m ? '<span class="mark">' + MARK_LABEL[m] + '</span>' : '<span class="mark mark--empty">—</span>'; }
  function options(list, selected) {
    return list.map((o) => {
      const v = Array.isArray(o) ? o[0] : o;
      const label = Array.isArray(o) ? o[1] : o;
      return '<option value="' + esc(v) + '"' + (String(v) === String(selected) ? ' selected' : '') + '>' + esc(label) + '</option>';
    }).join('');
  }
  function yearLabel(y) { return y + '年次'; }
  /** 予想GPAとGPAの差（例: （+0.05））。どちらかが無ければ空 */
  function gpaDelta(proj, base, digits) {
    if (proj == null || base == null) return '';
    const d = proj - base;
    return '（' + (d >= 0 ? '+' : '−') + Math.abs(d).toFixed(digits == null ? 2 : digits) + '）';
  }
  /** GPTの差（整数） */
  function gptDelta(proj, base) { return gpaDelta(proj, base, 0); }
  /** 予想成績の件数の説明（例: 予想成績 3科目・6単位を含む） */
  function expectedNote(ex) { return '予想成績 ' + ex.count + ' 科目・' + ex.credits + ' 単位を含む'; }
  function fyShort(y) { const fy = C.RULES.admissionYear + y - 1; return fy + '年度'; }

  /** 要件の進捗バー（修得済み→履修中→予定の分割バー＋必要単位の点線） */
  function reqBar(r, opts) {
    const o = opts || {};
    const scale = Math.max(r.min, r.planned, 1);
    const pct = (v) => (v / scale) * 100;
    const parts = [
      ['earned', 0, r.earned],
      ['enrolled', r.earned, r.enrolled - r.earned],
      ['planned', r.enrolled, r.planned - r.enrolled]
    ].filter((p) => p[2] > 0);
    const segs = parts.map((p, i) => '<span class="req__seg req__seg--' + p[0] + (i === parts.length - 1 ? ' is-last' : '') +
      '" style="left:' + pct(p[1]).toFixed(3) + '%;width:' + pct(p[2]).toFixed(3) + '%"></span>').join('');
    const minPct = pct(r.min);
    const labelShift = minPct > 88 ? 'translateX(-100%)' : (minPct < 8 ? 'translateX(0)' : 'translateX(-50%)');
    const b = REQ_BADGE[r.status];
    const lack = Math.max(0, r.min - r.earned);
    const aria = r.label + '：修得済み' + r.earned + '単位、履修中を含め' + r.enrolled + '単位、履修予定を含め' + r.planned + '単位、必要' + r.min + '単位。' + b[1];
    return '<div class="req">' +
      '<div class="req__top"><span class="req__name">' + esc(o.title || r.label) + '</span>' +
      '<span class="req__nums"><strong class="num">' + r.earned + '</strong> / ' + r.min + ' 単位　' + badge(b[0], b[1]) + '</span></div>' +
      '<div class="req__bar" role="img" aria-label="' + esc(aria) + '" style="margin-top:' + (r.min > 0 ? 22 : 8) + 'px">' + segs +
      (r.min > 0 ? '<span class="req__min" style="left:' + minPct.toFixed(3) + '%"><span class="req__minlabel" style="transform:' + labelShift + '">必要 ' + r.min + '</span></span>' : '') +
      '</div>' +
      '<div class="req__detail"><span>履修中 +' + (r.enrolled - r.earned) + '</span><span>履修予定 +' + (r.planned - r.enrolled) + '</span>' +
      (lack > 0 ? '<span>修得済みからあと ' + lack + ' 単位</span>' : '') + (r.planned > r.min ? '<span>計画上 ' + (r.planned - r.min) + ' 単位超過</span>' : '') + '</div>' +
      '</div>';
  }
  function levelLegend() {
    return '<div class="legend" aria-hidden="true">' +
      '<span class="legend__item"><span class="swatch swatch--earned"></span>修得済み</span>' +
      '<span class="legend__item"><span class="swatch swatch--enrolled"></span>履修中</span>' +
      '<span class="legend__item"><span class="swatch swatch--planned"></span>履修予定</span>' +
      '<span class="legend__item"><span class="swatch swatch--dash"></span>必要単位</span></div>';
  }

  // ===================== ヘッダー =====================
  function renderHeader() {
    const cg = R.currentGrade;
    const major = C.MAJORS[state.settings.major];
    const g = R.graduation.total;
    $('#header-meta').innerHTML =
      '<span class="pill">現在 <strong>' + cg + '年次</strong>' + esc(L.fiscalYearLabel(cg)) + '</span>' +
      (L.skipsMajor(state.settings) ? '<span class="pill">専攻修了 <strong>目指さない</strong></span>'
        : '<span class="pill">専攻 <strong>' + (major ? esc(major.label) : '未設定') + '</strong></span>') +
      '<span class="pill">修得 <strong class="num">' + g.earned + '</strong> / ' + g.min + ' 単位</span>' +
      '<span class="pill">GPA <strong class="num">' + fmt(R.gpa.overall.gpa) + '</strong></span>';
    document.querySelectorAll('.tab').forEach((b) => {
      if (b.dataset.tab === ui.tab) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
    });
  }

  // ===================== ダッシュボード =====================
  function viewDashboard() {
    const g = R.graduation;
    const cg = R.currentGrade;
    const annual = R.annual.find((a) => a.year === cg) || { total: 0, registered: 0, planned: 0 };
    const mp = R.major;
    const noMajor = L.skipsMajor(state.settings);
    const gradBadge = REQ_BADGE[g.ok.earned ? 'done' : g.ok.enrolled ? 'enrolled' : g.ok.planned ? 'planned' : 'short'];
    const majorBadge = mp ? REQ_BADGE[mp.ok.earned ? 'done' : mp.ok.enrolled ? 'enrolled' : mp.ok.planned ? 'planned' : 'short'] : null;

    const tiles = '<div class="tiles">' +
      '<div class="tile"><div class="tile__label">修得単位（卒業要件に算入）</div><div class="tile__value num">' + g.total.earned + '<small>/ ' + g.total.min + '</small></div>' +
      '<div class="tile__note">履修中を含め ' + g.total.enrolled + '・履修予定を含め ' + g.total.planned + '</div></div>' +
      '<div class="tile"><div class="tile__label">卒業要件</div><div class="tile__value" style="font-size:18px;margin-top:10px">' + badge(gradBadge[0], gradBadge[1]) + '</div>' +
      '<div class="tile__note">4区分の最低単位と124単位の両方</div></div>' +
      '<div class="tile"><div class="tile__label">GPA</div><div class="tile__value num">' + fmt(R.gpa.overall.gpa) + '</div>' +
      (R.gpa.expected.count ? '<div class="tile__proj">予想GPA <strong class="num">' + fmt(R.gpa.projected.gpa) + '</strong>' + gpaDelta(R.gpa.projected.gpa, R.gpa.overall.gpa) + '</div>' : '') +
      '<div class="tile__note">対象 ' + R.gpa.overall.credits + ' 単位' + (R.gpa.expected.count ? '<br>予想は' + expectedNote(R.gpa.expected) : '') + '</div></div>' +
      '<div class="tile"><div class="tile__label">GPT</div><div class="tile__value num">' + fmt(R.gpa.overall.gpt, 0) + '</div>' +
      (R.gpa.expected.count ? '<div class="tile__proj">予想GPT <strong class="num">' + fmt(R.gpa.projected.gpt, 0) + '</strong>' + gptDelta(R.gpa.projected.gpt, R.gpa.overall.gpt) + '</div>' : '') +
      '<div class="tile__note">Σ(単位数×GP)</div></div>' +
      '<div class="tile"><div class="tile__label">専攻修了' + (mp ? '（' + esc(C.MAJORS[mp.major].short) + '）' : '') + '</div><div class="tile__value" style="font-size:18px;margin-top:10px">' +
      (mp ? badge(majorBadge[0], majorBadge[1]) : '<span class="muted" style="font-size:14px">' + (noMajor ? '目指さない' : '専攻未設定') + '</span>') + '</div>' +
      '<div class="tile__note">' + (mp ? '①②③・※・★の条件' : noMajor ? '卒業には影響しません' : '<a href="#settings" data-action="tab" data-tab="settings">設定で専攻を選ぶ</a>') + '</div></div>' +
      '<div class="tile"><div class="tile__label">' + cg + '年次の履修単位</div><div class="tile__value num">' + annual.total + '<small>/ ' + C.RULES.annualCap + '</small></div>' +
      '<div class="tile__note">登録 ' + annual.registered + '・履修予定 ' + annual.planned + '（年間履修上限）</div></div>' +
      '</div>';

    const reqCard = '<section class="card" aria-labelledby="h-grad">' +
      '<div class="card__head"><div><h2 class="card__title" id="h-grad">卒業要件</h2>' +
      '<p class="card__desc">4年以上在学し、科目区分ごとの必要単位を含めて124単位以上修得（' + esc(C.RULES.degree) + '）</p></div>' + levelLegend() + '</div>' +
      '<div class="req-list">' + g.rows.map((r) => reqBar(r)).join('') + reqBar(g.total) + '</div>' +
      otherCreditsNote() + '</section>';

    const adv = '<section class="card" aria-labelledby="h-adv"><div class="card__head"><h2 class="card__title" id="h-adv">今後必要なこと</h2>' +
      '<span class="muted small">' + R.advice.filter((a) => a.level === 'danger').length + ' 件の要対応</span></div>' + adviceList(R.advice) + '</section>';

    let majorCard = '';
    if (mp) {
      majorCard = '<section class="card"><div class="card__head"><div><h2 class="card__title">' + esc(mp.label) + ' の修了要件</h2>' +
        '<p class="card__desc">○印の科目だけが算入されます。詳細は「専攻修了」タブ。</p></div>' + levelLegend() + '</div>' +
        '<div class="grid grid-3">' + mp.groups.map((gr) => '<div>' + reqBar(gr) + '</div>').join('') + '</div>' +
        '<p class="small muted" style="margin:12px 0 0">※履修登録必須: ' + mp.regReq.filter((r) => r.level === 'earned' || r.level === 'enrolled').length + ' / ' + mp.regReq.length + ' 科目登録済み' +
        '（履修予定を含め ' + mp.regReq.filter((r) => r.level !== 'none').length + '）　★修得必須: ' + mp.stars.map((s) => esc(s.course.name) + ' ' + STATE_BADGE[s.state][1]).join('、') + '</p></section>';
    }

    return '<div class="stack">' + tiles + '<div class="grid grid-main">' + reqCard + adv + '</div>' + majorCard + '</div>';
  }

  function otherCreditsNote() {
    const t = R.graduation.tally;
    const items = [];
    if (t.planned.byCat.tagakugun > 0 || t.planned.cutDetail.tagakugun > 0) items.push('他学群専門科目: ' + t.earned.byCat.tagakugun + ' 単位修得（履修予定を含め ' + t.planned.byCat.tagakugun + '、上限16単位。専門60単位には含まれません）');
    if (t.planned.byCat.other > 0) items.push('区分なしの科目: ' + t.earned.byCat.other + ' 単位修得（履修予定を含め ' + t.planned.byCat.other + '）');
    const outside = R.list.filter((c) => c.outside && c._level === 'earned').reduce((s, c) => s + c.credits, 0);
    if (outside > 0) items.push('卒業要件外の科目 ' + outside + ' 単位は数えていません');
    if (t.planned.cut > 0) items.push('上限超過のため ' + t.planned.cut + ' 単位を除外');
    return items.length ? '<p class="small muted" style="margin:14px 0 0">' + items.map(esc).join('<br>') + '</p>' : '';
  }

  function adviceList(items) {
    const icon = { danger: '!', warn: '!', info: 'i', ok: '✓' };
    const word = { danger: '要対応', warn: '注意', info: '情報', ok: 'OK' };
    if (!items.length) return '<p class="empty">特にありません。</p>';
    return '<ul class="advice">' + items.map((a) => '<li class="advice__item advice__item--' + a.level + '">' +
      '<span class="advice__icon" aria-hidden="true">' + icon[a.level] + '</span>' +
      '<div><div class="advice__title"><span class="advice__level">' + word[a.level] + '</span>' + esc(a.title) + '</div>' +
      (a.detail ? '<div class="advice__detail">' + esc(a.detail) + '</div>' : '') + '</div></li>').join('') + '</ul>';
  }

  // ===================== 科目を追加 =====================
  function catalogFilterOptions() {
    return [['all', 'すべての区分'], ['jinbun', '人文・社会科学等科目'], ['shizen', '自然科学等科目'], ['kougaku', '工学系共通科目'],
      ['senmon.kiso', '専門基礎科目'], ['senmon.hatten', '専門発展科目'], ['senmon.ryouiki', '専攻領域科目']];
  }
  function catalogRows() {
    const q = ui.search.trim().toLowerCase();
    const rows = C.COURSES.filter((cc) => {
      if (ui.catFilter !== 'all') {
        const [cat, sub] = ui.catFilter.split('.');
        if (cc.cat !== cat || (sub && cc.sub !== sub)) return false;
      }
      if (ui.markFilter === 'ai' && !cc.marks.ai) return false;
      if (ui.markFilter === 'di' && !cc.marks.di) return false;
      if (ui.markFilter === 'reg' && cc.marks.ai !== 'r' && cc.marks.di !== 'r') return false;
      if (q && cc.name.toLowerCase().indexOf(q) < 0 && (cc.note || '').toLowerCase().indexOf(q) < 0) return false;
      const st = L.courseState(R.list, cc.id);
      if (st === 'none' && L.hiddenForMode(cc, state.settings.gradMode)) return false; // 学士特別研究は3年次半卒業の設定のときだけ
      if (ui.hideTaken && st !== 'none' && st !== 'failed') return false;
      return true;
    });
    if (!rows.length) return '<tr><td colspan="7" class="empty">条件に合う科目がありません</td></tr>';
    return rows.map(catalogRow).join('');
  }
  /** 授業科目表の行で選ぶ「追加する内容」。学年の初期値は配当年次、状態の初期値は学年から決める */
  function addChoice(cc) {
    const o = ui.addRow[cc.id] || {};
    const year = o.year || clampYear(cc.years[0]);
    const status = o.status || L.defaultStatusForYear(year, R.currentGrade);
    return { year, term: o.term || cc.term || 'その他', status, grade: status === 'graded' ? (o.grade || '') : '' };
  }
  function catalogRow(cc) {
    const st = L.courseState(R.list, cc.id);
    const b = STATE_BADGE[st];
    const tags = (st === 'none' ? '' : badge(b[0], b[1])) +
      (cc.outside ? '<span class="tag tag--warn">卒業要件外</span>' : '') +
      (cc.source === 'houso' ? '<span class="tag">放送大学</span>' : '') +
      (cc.note && cc.source !== 'houso' && !cc.outside ? '<span class="tag">' + esc(cc.note) + '</span>' : '');
    const a = addChoice(cc);
    const id = esc(cc.id);
    const sel = (field, opts, val, label) => '<select class="select compact" data-add-id="' + id + '" data-add-field="' + field + '" aria-label="' + esc(cc.name + 'の' + label) + '">' + options(opts, val) + '</select>';
    const ctrl = '<div class="add-ctrl">' +
      sel('year', [1, 2, 3, 4, 5, 6].map((y) => [y, y + '年次']), a.year, '学年') +
      sel('term', termOptions(), a.term, '時期') +
      sel('status', [['graded', '履修済み'], ['enrolled', '履修中'], ['planned', '履修予定']], a.status, '状態') +
      (a.status === 'graded' ? sel('grade', [['', '成績…']].concat(GRADE_KEYS.map((g) => [g, g])), a.grade, '成績') : '<span></span>') +
      '<button type="button" class="btn btn--small' + (st === 'none' || st === 'failed' ? ' btn--primary' : '') + '" data-action="add-catalog" data-id="' + id + '" aria-label="' + esc(cc.name) + 'を追加">追加</button>' +
      '</div>';
    return '<tr data-row-id="' + id + '" class="' + (st === 'earned' ? 'catalog-row--taken' : '') + '">' +
      '<td>' + esc(cc.name) + tags + '</td>' +
      '<td>' + catTag(cc.cat, cc.sub) + '</td>' +
      '<td class="center num">' + cc.years.join('・') + '</td>' +
      '<td class="center num">' + cc.credits + '</td>' +
      '<td class="center">' + markCell(cc.marks.ai) + '</td>' +
      '<td class="center">' + markCell(cc.marks.di) + '</td>' +
      '<td>' + ctrl + '</td>' +
      '</tr>';
  }
  /** 1行だけ描き直す（選んだ欄にフォーカスを戻す） */
  function refreshCatalogRow(id, focusField) {
    const tr = document.querySelector('#catalog-body tr[data-row-id="' + (window.CSS && CSS.escape ? CSS.escape(id) : id) + '"]');
    const cc = C.byId(id);
    if (!tr || !cc) return;
    const tmp = document.createElement('tbody');
    tmp.innerHTML = catalogRow(cc);
    const row = tmp.firstElementChild;
    tr.replaceWith(row);
    const f = focusField && row.querySelector('[data-add-field="' + focusField + '"]');
    if (f) f.focus();
  }
  function viewAdd() {
    const filters = '<div class="toolbar">' +
      '<label class="field grow"><span>科目名で検索</span><input class="input" type="search" data-ui="search" value="' + esc(ui.search) + '" placeholder="例: データ、English、DX"></label>' +
      '<label class="field"><span>区分</span><select class="select" data-ui="catFilter">' + options(catalogFilterOptions(), ui.catFilter) + '</select></label>' +
      '<label class="field"><span>専攻の印</span><select class="select" data-ui="markFilter">' + options([['all', 'すべて'], ['ai', 'AI・DS専攻の○'], ['di', 'DI専攻の○'], ['reg', '※履修登録必須のみ']], ui.markFilter) + '</select></label>' +
      '<label class="check" style="padding-bottom:6px"><input type="checkbox" data-ui="hideTaken"' + (ui.hideTaken ? ' checked' : '') + '>修得済み・履修中・履修予定の科目を隠す</label>' +
      '</div>';

    const catalog = '<section class="card"><div class="card__head"><div><h2 class="card__title">授業科目表から追加</h2>' +
      '<p class="card__desc">令和7年度入学生の授業科目表のうち、データ＆イノベーション学群で履修できる科目（正誤表反映済み）。○=専攻修了要件科目、※=履修登録必須、★=修得必須。</p>' +
      '<p class="card__desc">各行で学年・時期・状態（履修済み／履修中／履修予定）を選んでから「追加」を押します。学年の初期値は配当年次、時期の初期値は未定（放送大学の科目は2学期）、状態の初期値はその学年から決まります（今より前の学年＝履修済み、今の学年＝履修中、先の学年＝履修予定）。履修済みのときは成績も選べます。追加後も「登録した科目」で直せます。</p></div></div>' +
      filters +
      '<div class="table-wrap table-scroll"><table class="table table--compact table--catalog"><thead><tr><th>科目名</th><th>区分</th><th class="center">配当</th><th class="center">単位</th><th class="center">AI・DS</th><th class="center">DI</th><th>追加する内容（学年・時期・状態・成績）</th></tr></thead>' +
      '<tbody id="catalog-body">' + catalogRows() + '</tbody></table></div></section>';

    const catOpts = [];
    Object.keys(C.CATEGORIES).forEach((k) => {
      const c = C.CATEGORIES[k];
      Object.keys(c.subs).forEach((s) => catOpts.push([k + '.' + s, c.label === c.subs[s] || k === 'kougaku' || k === 'tagakugun' || k === 'other' ? c.label : c.label.replace(/（.*）/, '') + '／' + c.subs[s]]));
    });
    const custom = '<section class="card"><div class="card__head"><div><h2 class="card__title">一覧にない科目を追加</h2>' +
      '<p class="card__desc">他学群の専門科目、単位互換（高知大学・高知県立大学・放送大学）、既修得単位の認定、教職科目など。</p></div></div>' +
      '<form id="custom-form" class="stack" autocomplete="off">' +
      '<label class="field"><span>科目名</span><input class="input" name="name" required maxlength="120" placeholder="例: アルゴリズムとデータ構造"></label>' +
      '<div class="form-grid">' +
      '<label class="field"><span>単位数</span><input class="input" name="credits" type="number" min="0" max="20" step="1" value="2" required></label>' +
      '<label class="field"><span>学年</span><select class="select" name="year">' + options([1, 2, 3, 4, 5, 6].map((y) => [y, y + '年次']), R.currentGrade) + '</select></label>' +
      '<label class="field"><span>時期</span><select class="select" name="term">' + options(termOptions(), '1Q') + '</select></label>' +
      '</div>' +
      '<label class="field"><span>卒業要件上の区分</span><select class="select" name="cat">' + options(catOpts, 'tagakugun.tagakugun') + '</select></label>' +
      '<div class="form-grid">' +
      '<label class="field"><span>開講元</span><select class="select" name="source">' + options(Object.keys(C.SOURCES).map((k) => [k, C.SOURCES[k]]), 'kut') + '</select></label>' +
      '<label class="field"><span>状態</span><select class="select" name="status">' + options([['graded', '履修済み'], ['enrolled', '履修中'], ['planned', '履修予定']], 'planned') + '</select></label>' +
      '<label class="field" id="custom-grade-field">' + customGradeField('planned') + '</label>' +
      '</div>' +
      '<label class="check"><input type="checkbox" name="outside">卒業要件外の科目（教職・学芸員の科目など。単位に数えず、年間履修上限にも含めない）</label>' +
      '<label class="field"><span>メモ（任意）</span><input class="input" name="memo" maxlength="300"></label>' +
      '<div><button type="submit" class="btn btn--primary">この科目を追加</button></div>' +
      '<p class="small muted" style="margin:0">他学群専門科目は16単位まで卒業要件に算入され、専門科目60単位には含まれません。単位互換で算入できるのは高知大学・高知県立大学が各8単位、放送大学が4単位までです。</p>' +
      '</form></section>';

    return '<div class="grid grid-add">' + catalog + custom + '</div>';
  }

  /** 一覧外の科目フォームの成績欄: 履修済みなら「成績」、履修中・履修予定なら「予想成績」 */
  function customGradeField(status) {
    return status === 'graded'
      ? '<span>成績</span><select class="select" name="grade">' + options([['', '—']].concat(GRADE_KEYS.map((g) => [g, g])), '') + '</select>'
      : '<span>予想成績（任意）</span><select class="select" name="grade">' + options([['', '—']].concat(EXPECT_KEYS.map((g) => [g, g])), '') + '</select>';
  }
  function addFromCatalog(id, override) {
    const cc = C.byId(id);
    if (!cc) return;
    const st = L.courseState(R.list, id);
    if (st === 'earned' && !window.confirm('「' + cc.name + '」は既に修得済みです。もう一度追加しますか？（単位は重複して数えません）')) return;
    if ((st === 'enrolled' || st === 'planned') && !override && !window.confirm('「' + cc.name + '」は既に履修中・履修予定に入っています。追加しますか？')) return;
    const a = override || addChoice(cc);
    const rec = normalizeCourse({
      catalogId: cc.id, name: cc.name, credits: cc.credits, cat: cc.cat, sub: cc.sub,
      year: a.year, term: a.term, status: a.status, grade: a.status === 'graded' ? (a.grade || '') : '',
      source: cc.source, outside: cc.outside
    });
    state.courses.push(rec);
    save();
    if (!override) delete ui.addRow[cc.id]; // 追加したら、その行の選択は初期値に戻す
    toast('「' + cc.name + '」を追加しました（' + rec.year + '年次・' + TERM_LABEL(rec.term) + '・' + STATUS_LABEL[rec.status] +
      (rec.grade ? ' ' + rec.grade : rec.status === 'graded' ? '・成績は未入力' : '') + '）');
  }

  // ===================== 登録した科目 =====================
  function viewList() {
    const list = R.list.slice().sort((a, b) => L.orderKey(a) - L.orderKey(b));
    const years = Array.from(new Set(list.map((c) => c.year))).sort((a, b) => a - b);
    const filtered = list.filter((c) => (ui.listYear === 'all' || String(c.year) === ui.listYear) && (ui.listStatus === 'all' || c.status === ui.listStatus));
    const toolbar = '<div class="toolbar">' +
      '<label class="field"><span>学年</span><select class="select" data-ui="listYear">' + options([['all', 'すべて']].concat(years.map((y) => [String(y), y + '年次'])), ui.listYear) + '</select></label>' +
      '<label class="field"><span>状態</span><select class="select" data-ui="listStatus">' + options([['all', 'すべて'], ['graded', '履修済み'], ['enrolled', '履修中'], ['planned', '履修予定']], ui.listStatus) + '</select></label>' +
      '<span class="muted small" style="padding-bottom:8px">' + filtered.length + ' 科目を表示（全 ' + list.length + ' 科目）</span>' +
      '<span style="flex:1"></span><button type="button" class="btn" data-action="tab" data-tab="add">＋ 科目を追加</button></div>';
    if (!list.length) {
      return '<section class="card">' + toolbar + '<p class="empty">まだ科目がありません。「科目を追加」から登録するか、「設定・データ」でサンプルデータを読み込んで試せます。</p></section>';
    }
    const ex = R.gpa.expected;
    const summary = '<div class="list-summary"><span>GPA <strong class="num">' + fmt(R.gpa.overall.gpa) + '</strong></span>' +
      (ex.count ? '<span>予想GPA <strong class="num">' + fmt(R.gpa.projected.gpa) + '</strong>' + gpaDelta(R.gpa.projected.gpa, R.gpa.overall.gpa) + '</span><span class="muted small">' + expectedNote(ex) + '</span>'
        : '<span class="muted small">履修中・履修予定の科目に予想成績を入れると、予想GPAを表示します</span>') + '</div>';
    let body = '';
    years.forEach((y) => {
      const rows = filtered.filter((c) => c.year === y);
      if (!rows.length) return;
      const yg = R.gpa.years.find((v) => v.year === y);
      const an = R.annual.find((v) => v.year === y);
      body += '<tr class="group-row"><td colspan="10">' + y + '年次（' + esc(L.fiscalYearLabel(y)) + '）　履修 ' + (an ? an.total : 0) + ' / ' + C.RULES.annualCap + ' 単位・修得 ' + (yg ? yg.earned : 0) + ' 単位・GPA ' + fmt(yg && yg.gpa) +
        (yg && yg.expected.count ? '・予想GPA ' + fmt(yg.projGpa) + '（' + expectedNote(yg.expected) + '）' : '') + '</td></tr>';
      body += rows.map(listRow).join('');
    });
    return '<section class="card"><div class="card__head"><div><h2 class="card__title">登録した科目</h2>' +
      '<p class="card__desc">表の中で学年・時期・状態・成績を直接変更できます（自動保存）。成績は状態が「履修済み」の科目だけ入力できます（不合格だった科目も「履修済み」にして成績をFにします）。履修中・履修予定の科目には予想成績を入れられ、GPAのシミュレーションに使います。</p></div></div>' +
      toolbar + summary + '<div class="table-wrap"><table class="table"><thead><tr><th>科目名</th><th>区分</th><th class="center">単位</th><th>学年</th><th>時期</th><th>状態</th><th>成績</th><th>予想</th><th class="center">AI/DI</th><th></th></tr></thead><tbody>' +
      body + '</tbody></table></div></section>';
  }
  function listRow(c) {
    const cc = c._cat;
    const tags = (c.outside ? '<span class="tag tag--warn">卒業要件外</span>' : '') +
      (c.source !== 'kut' ? '<span class="tag">' + esc(C.SOURCES[c.source]) + '</span>' : '') +
      (c._superseded ? '<span class="tag">再履修で合格→W扱い</span>' : '') +
      (c._dup ? '<span class="tag tag--warn">重複（数えない）</span>' : '') +
      (!cc ? '<span class="tag">一覧外</span>' : '') +
      (c.gpaExclude ? '<span class="tag">GPA対象外</span>' : '');
    const u = esc(c.uid);
    const credits = cc ? '<span class="num">' + c.credits + '</span>' : '<input class="input compact w-num" type="number" min="0" max="20" data-uid="' + u + '" data-field="credits" value="' + c.credits + '" aria-label="単位数">';
    return '<tr class="' + (c._level === 'dup' ? 'is-dim' : '') + '">' +
      '<td>' + esc(c.name) + tags + (c.memo ? '<div class="small muted">' + esc(c.memo) + '</div>' : '') + '</td>' +
      '<td>' + catTag(c.cat, c.sub) + '</td>' +
      '<td class="center">' + credits + '</td>' +
      '<td><select class="select compact" data-uid="' + u + '" data-field="year" aria-label="学年">' + options([1, 2, 3, 4, 5, 6].map((y) => [y, y + '年次']), c.year) + '</select></td>' +
      '<td><select class="select compact" data-uid="' + u + '" data-field="term" aria-label="時期">' + options(termOptions(c.term), c.term) + '</select></td>' +
      '<td><select class="select compact" data-uid="' + u + '" data-field="status" aria-label="状態">' + options([['graded', '履修済み'], ['enrolled', '履修中'], ['planned', '履修予定']], c.status) + '</select></td>' +
      '<td>' + (c.status === 'graded'
        ? '<select class="select compact" data-uid="' + u + '" data-field="grade" aria-label="成績">' + options([['', '—']].concat(GRADE_KEYS.map((g) => [g, g])), c.grade) + '</select>'
        : '<span class="muted small" title="状態を「履修済み」にすると入力できます">—</span>') + '</td>' +
      '<td>' + (c.status === 'graded' ? '<span class="muted small">—</span>' : '<select class="select compact" data-uid="' + u + '" data-field="expectedGrade" aria-label="予想成績">' + options([['', '—']].concat(EXPECT_KEYS.map((g) => [g, g])), c.expectedGrade) + '</select>') + '</td>' +
      '<td class="center small">' + (cc ? (cc.marks.ai ? MARK_LABEL[cc.marks.ai] : '—') + ' / ' + (cc.marks.di ? MARK_LABEL[cc.marks.di] : '—') : '') + '</td>' +
      '<td><button type="button" class="btn btn--small btn--ghost btn--danger" data-action="delete" data-uid="' + u + '" aria-label="' + esc(c.name) + 'を削除">削除</button></td>' +
      '</tr>';
  }

  // ===================== 履修計画表 =====================
  function viewPlan() {
    const maxYear = Math.max(4, ...R.list.map((c) => c.year));
    // 列は時期の並び順どおり。1Q〜4Qと夏季・冬季集中は常に表示し、1学期・2学期・通年・未定は使われているときだけ表示する
    const cols = L.TERM_LIST.filter((t) => C.ALWAYS_SHOWN_TERMS.indexOf(t) >= 0 || R.list.some((c) => c.term === t));
    const isQuarter = (t) => /^[1-4]Q$/.test(t);
    const colHead = (t) => (C.INTENSIVE_TERMS.indexOf(t) >= 0 ? esc(t) + '<span class="plan__hsub">' + (t === '夏季集中' ? '9月頃' : '2月頃') + '</span>' : esc(TERM_LABEL(t)));
    const colClass = (t) => (isQuarter(t) ? '' : ' is-sub');
    const colMin = (t) => (isQuarter(t) ? 124 : 96);
    const template = 'var(--plan-year-w) ' + cols.map((t) => 'minmax(' + colMin(t) + 'px, ' + (isQuarter(t) ? '1fr' : '0.7fr') + ')').join(' ');
    // 表の最小幅（学年の列＋各列の最小幅）。画面より広いときは外枠で横スクロールする
    const minWidth = 'calc(var(--plan-year-w) + ' + cols.reduce((sum, t) => sum + colMin(t), 0) + 'px)';
    let html = '<div class="plan" role="table" aria-label="学年と時期ごとの履修計画" style="grid-template-columns:' + template + ';min-width:' + minWidth + '">' +
      '<div class="plan__h" role="columnheader">学年</div>' + cols.map((c) => '<div class="plan__h' + colClass(c) + '" role="columnheader">' + colHead(c) + '</div>').join('');
    for (let y = 1; y <= maxYear; y++) {
      const an = R.annual.find((a) => a.year === y) || { registered: 0, planned: 0, total: 0, over: false };
      const cap = C.RULES.annualCap;
      const w1 = Math.min(100, (an.registered / cap) * 100);
      const w2 = Math.min(100 - w1, (an.planned / cap) * 100);
      html += '<div class="plan__year" role="rowheader"><strong>' + y + '年次' + (y === R.currentGrade ? ' <span class="tag">いま</span>' : '') + '</strong>' +
        '<span class="small muted">' + esc(fyShort(y)) + '</span>' +
        '<div class="small" style="margin-top:4px">' + an.total + ' / ' + cap + ' 単位' + (an.over ? ' <span class="status status--short">上限超過</span>' : '') + '</div>' +
        '<div class="meter" aria-hidden="true"><span class="meter__fill' + (an.over ? ' meter__fill--over' : '') + '" style="width:' + w1 + '%"></span><span class="meter__fill meter__fill--planned" style="width:' + w2 + '%"></span></div></div>';
      cols.forEach((t, i) => {
        const items = R.list.filter((c) => c.year === y && c.term === t).sort((a, b) => L.orderKey(a) - L.orderKey(b));
        html += '<div class="plan__cell' + colClass(t) + (i === cols.length - 1 ? ' is-row-end' : '') + '" role="cell">' + items.map(chip).join('') + '</div>';
      });
    }
    html += '</div>';
    const legend = '<div class="legend" style="margin-bottom:10px">' +
      Object.keys(C.CATEGORIES).map((k) => '<span class="legend__item"><span class="cat-dot cat-dot--' + k + '"></span>' + esc(C.CATEGORIES[k].short) + '</span>').join('') +
      '<span class="legend__item">｜ 枠線: 実線=修得済み・履修中、点線=予定、取消線=不合格</span></div>';
    return '<section class="card"><div class="card__head"><div><h2 class="card__title">履修計画表</h2>' +
      '<p class="card__desc">学年×時期の一覧です。1学期・2学期・通年・未定の列は、その時期の科目があるときだけ表示します。学年の欄のバーは年間履修上限48単位に対する登録・履修予定の単位（卒業要件外の科目は含みません。集中講義は含みます）。</p></div></div>' +
      legend +
      '<div class="plan-nav" hidden><span class="small muted">表が画面に収まりません。ボタン・横スクロール・ドラッグで左右に動かせます。</span>' +
      '<span class="plan-nav__btns"><button type="button" class="btn btn--small" data-action="plan-scroll" data-dir="-1" aria-label="表を左へ動かす">◀ 左へ</button>' +
      '<button type="button" class="btn btn--small" data-action="plan-scroll" data-dir="1" aria-label="表を右へ動かす">右へ ▶</button></span></div>' +
      '<div class="plan-wrap" tabindex="0" role="region" aria-label="履修計画表（左右キーで横に動かせます）">' + html + '</div></section>';
  }
  function chip(c) {
    const lv = c._level;
    const title = c.name + '（' + c.credits + '単位・' + (STATE_BADGE[lv] ? STATE_BADGE[lv][1] : '') + (c._grade ? '・' + c._effGrade : '') + '）';
    return '<div class="chip chip--' + lv + '" title="' + esc(title) + '">' +
      '<span class="cat-dot cat-dot--' + esc(c.cat) + '" aria-hidden="true"></span>' +
      '<span class="chip__name">' + esc(c.name) + (c.status === 'graded' && c._grade ? '<span class="chip__grade">' + esc(c._effGrade) + '</span>' : '') + '</span>' +
      '<span class="chip__cr">' + c.credits + '単位' + (lv === 'planned' ? '・履修予定' : lv === 'enrolled' ? '・履修中' : '') + '</span></div>';
  }

  // ===================== 専攻修了 =====================
  /** 専攻・副専攻の選択欄（「専攻修了」と「設定・データ」で共通） */
  function majorFields(s) {
    const keys = Object.keys(C.MAJORS);
    const noMajor = L.skipsMajor(s);
    const majorOpts = [['', '未設定']].concat(keys.map((k) => [k, C.MAJORS[k].label]), [[L.NO_MAJOR, '専攻修了を目指さない']]);
    const subOpts = [['', 'なし']].concat(noMajor ? [] : keys.filter((k) => k !== s.major).map((k) => [k, C.MAJORS[k].label]));
    return '<label class="field"><span>専攻</span><select class="select" data-setting="major">' + options(majorOpts, s.major) + '</select></label>' +
      '<label class="field"><span>副専攻（任意）</span><select class="select" data-setting="subMajor"' + (noMajor ? ' disabled title="副専攻は専攻を修了することが前提です"' : '') + '>' + options(subOpts, s.subMajor) + '</select></label>';
  }

  function viewMajor() {
    const s = state.settings;
    const noMajor = L.skipsMajor(s);
    const head = '<section class="card"><div class="toolbar" style="margin:0">' +
      majorFields(s) +
      '</div>' + (L.isEarlyMode(s.gradMode) ? '<p class="small" style="margin:8px 0 0">卒業予定: <strong>' + esc(GRAD_MODE_LABEL[s.gradMode]) + '</strong><span class="muted">（「設定・データ」で変更できます）</span></p>' : '') +
      '<p class="small muted" style="margin:8px 0 0">専攻の選択は2年次終了時、配属は3年次第1クォータ。原則として3年次以降の専攻変更はできません。</p></section>';

    // 専攻修了を目指さない場合の説明
    const skipCard = !noMajor ? '' : '<section class="card"><div class="card__head"><div><h2 class="card__title">専攻修了を目指さない場合</h2>' +
      '<p class="card__desc">卒業要件だけで計算し、専攻修了に関わるチェックやアドバイスは表示しません。</p></div></div>' +
      '<ul class="small" style="margin:0;padding-left:18px">' +
      '<li>卒業と学位には影響しません。卒業要件は在学期間と、区分ごとの必要単位を含む124単位以上で、学位は学群で決まります。</li>' +
      '<li>卒業時に専攻の修了証明書は発行されません。副専攻も、専攻を修了することが前提なので修了できません。</li>' +
      '<li>専攻を修了する見込みのときに卒業見込証明書へ書かれる「専攻の修了見込み」が付きません。</li>' +
      '<li>大学院への進学などで専攻修了や卒業研究が条件になるかは、このツールでは確認できていません。教務課・指導教員に確認してください。</li>' +
      '<li>後から目指すことにした場合は、上の「専攻」を選び直すと、登録した科目をもとに計算し直します。</li></ul></section>';

    // 2専攻の比較
    const both = Object.keys(C.MAJORS).map((k) => L.majorProgress(R.list, k, s.gradMode));
    const cmp = '<section class="card"><div class="card__head"><div><h2 class="card__title">2つの専攻の比較</h2><p class="card__desc">修得済み（履修予定を含めた単位）。専攻選び・副専攻の検討に使えます。</p></div></div>' +
      '<div class="table-wrap"><table class="table"><thead><tr><th>専攻</th><th class="num">①工学系共通・専門基礎（16）</th><th class="num">②専門発展（10）</th><th class="num">③専攻領域（16）</th><th class="num">※登録済み／必須</th><th>★修得必須</th><th>修了</th></tr></thead><tbody>' +
      both.map((m) => {
        const okKey = m.ok.earned ? 'done' : m.ok.enrolled ? 'enrolled' : m.ok.planned ? 'planned' : 'short';
        return '<tr><td class="nowrap">' + esc(m.label) + '</td>' + m.groups.map((g) => '<td class="num">' + g.earned + '（' + g.planned + '）</td>').join('') +
          '<td class="num">' + m.regReq.filter((r) => r.level === 'earned' || r.level === 'enrolled').length + '（' + m.regReq.filter((r) => r.level !== 'none').length + '）/ ' + m.regReq.length + '</td>' +
          '<td>' + m.stars.map((x) => esc(x.course.name) + ' ' + STATE_BADGE[x.state][1]).join('、') + '</td>' +
          '<td>' + badge(REQ_BADGE[okKey][0], REQ_BADGE[okKey][1]) + '</td></tr>';
      }).join('') + '</tbody></table></div></section>';

    // 専攻配属の条件
    const ms = R.majorSelection;
    const msCard = '<section class="card"><div class="card__head"><div><h2 class="card__title">専攻配属の条件</h2><p class="card__desc">2年次終了時の修得単位が60単位以上なら、3年次第1クォータに専攻へ配属されます。60単位未満の場合は、60単位以上になったクォータの末に配属できます（2年次までに登録した科目で計算）。</p></div></div>' +
      reqBar({ label: '2年次終了時の修得単位', min: ms.min, earned: ms.earned, enrolled: ms.enrolled, planned: ms.planned, status: ms.earned >= ms.min ? 'done' : ms.enrolled >= ms.min ? 'enrolled' : ms.planned >= ms.min ? 'planned' : 'short' }) + '</section>';

    const mp = R.major;
    if (!mp) return '<div class="stack">' + head + skipCard + cmp + msCard + '</div>';

    const groups = '<section class="card"><div class="card__head"><div><h2 class="card__title">' + esc(mp.label) + ' の修了要件</h2>' +
      '<p class="card__desc">各区分で○印の付いた科目の単位だけを数えます。満たすと卒業時に専攻の修了証明書が発行されます。</p></div>' + levelLegend() + '</div>' +
      '<div class="req-list">' + mp.groups.map((g) => reqBar(g)).join('') + '</div></section>';

    const regRows = mp.regReq.slice().sort((a, b) => a.course.years[0] - b.course.years[0]).map((r) => {
      const late = r.level === 'none' && Math.max.apply(null, r.course.years) < R.currentGrade;
      const b = r.state === 'failed' ? ['enrolled', '登録済み（不合格）'] : STATE_BADGE[r.state];
      return '<tr><td>' + esc(r.course.name) + (late ? '<span class="tag tag--warn">配当年次を過ぎています</span>' : '') + '</td><td>' + catTag(r.course.cat, r.course.sub) + '</td><td class="center num">' + r.course.years.join('・') + '</td><td class="center num">' + r.course.credits + '</td><td>' + badge(b[0], b[1]) + '</td>' +
        '<td>' + (r.level === 'none' ? '<button type="button" class="btn btn--small" data-action="add-plan" data-id="' + esc(r.course.id) + '">予定に追加</button>' : '') + '</td></tr>';
    }).join('');
    const starRows = mp.stars.map((x) => '<tr><td>' + esc(x.course.name) + '</td><td>' + catTag(x.course.cat, x.course.sub) + '</td><td class="center num">' + x.course.years.join('・') + '</td><td class="center num">' + x.course.credits + '</td><td>' + badge(STATE_BADGE[x.state][0], STATE_BADGE[x.state][1]) + '</td>' +
      '<td>' + (x.state === 'none' || x.state === 'failed' ? '<button type="button" class="btn btn--small" data-action="add-plan" data-id="' + esc(x.course.id) + '">予定に追加</button>' : '') + '</td></tr>').join('');
    const reqTables = '<section class="card"><div class="card__head"><div><h2 class="card__title">※履修登録必須・★修得必須の科目</h2>' +
      '<p class="card__desc">※印は履修登録が必須（不合格でも登録は満たす）、★印は単位の修得が必須です。' + (s.gradMode === '3.5' ? '3年次半卒業では学士特別研究（4単位）が★です。' : '卒業研究（8単位）が★です。') + '</p></div></div>' +
      '<div class="table-wrap"><table class="table"><thead><tr><th>科目名</th><th>区分</th><th class="center">配当</th><th class="center">単位</th><th>状態</th><th></th></tr></thead><tbody>' +
      '<tr class="group-row"><td colspan="6">★ 修得必須</td></tr>' + starRows +
      '<tr class="group-row"><td colspan="6">※ 履修登録必須（' + mp.regReq.length + '科目）</td></tr>' + regRows + '</tbody></table></div></section>';

    const cands = L.majorCandidates(R.list, mp.major).filter((x) => x.mark === 'o');
    const gl = { group1: '①工学系共通・専門基礎', hatten: '②専門発展', ryouiki: '③専攻領域' };
    const candCard = '<section class="card"><div class="card__head"><div><h2 class="card__title">まだ履修していない○印の科目（履修候補）</h2>' +
      '<p class="card__desc">専攻修了の単位に数えられる科目のうち、まだ登録していないもの。「予定に追加」で履修計画に入ります。</p></div></div>' +
      (cands.length ? '<div class="table-wrap table-scroll"><table class="table"><thead><tr><th>科目名</th><th>区分</th><th class="center">配当</th><th class="center">単位</th><th></th></tr></thead><tbody>' +
        cands.map((x) => '<tr><td>' + esc(x.course.name) + (x.state === 'failed' ? '<span class="tag tag--warn">不合格・再履修候補</span>' : '') + '</td><td>' + esc(gl[x.group]) + '</td><td class="center num">' + x.course.years.join('・') + '</td><td class="center num">' + x.course.credits + '</td>' +
          '<td><button type="button" class="btn btn--small" data-action="add-plan" data-id="' + esc(x.course.id) + '">予定に追加</button></td></tr>').join('') + '</tbody></table></div>'
        : '<p class="empty">○印の科目はすべて登録済みです。</p>') + '</section>';

    let subCard = '';
    const sm = R.subMajor;
    if (sm) {
      const mainKey = sm.mainOk.earned ? 'done' : sm.mainOk.enrolled ? 'enrolled' : sm.mainOk.planned ? 'planned' : 'short';
      subCard = '<section class="card"><div class="card__head"><div><h2 class="card__title">副専攻: ' + esc(sm.label) + '</h2>' +
        '<p class="card__desc">専攻修了を前提に、副専攻とする専攻の①工学系共通・専門基礎（16）と②専門発展（10）の最低単位を満たすこと。専攻と同じ科目を両方に数えてよいかは便覧や取扱要領に明記がないため、ここでは区別せずに数えています（教務課に確認してください）。</p></div></div>' +
        '<p class="small" style="margin:0 0 10px">前提の専攻修了: ' + badge(REQ_BADGE[mainKey][0], REQ_BADGE[mainKey][1]) + '</p>' +
        '<div class="req-list">' + sm.groups.map((g) => reqBar(g)).join('') + '</div></section>';
    }

    return '<div class="stack">' + head + '<div class="grid grid-2">' + groups + msCard + '</div>' + reqTables +
      (subCard ? '<div class="grid grid-2">' + candCard + subCard + '</div>' : candCard) + cmp + '</div>';
  }

  // ===================== GPA・GPT =====================
  function gpaChart(years, showRef) {
    const W = 640, H = 270;
    const m = { l: 36, r: 120, t: 24, b: 34 };
    const pw = W - m.l - m.r, ph = H - m.t - m.b;
    const n = years.length;
    const band = pw / n;
    const bw = Math.min(24, band * 0.45);
    const y = (v) => m.t + ph - (v / 4) * ph;
    let svg = '<svg class="chart" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-labelledby="gpa-chart-title">' +
      '<title id="gpa-chart-title">学年ごとのGPA（棒）と、その学年までの通算GPA（線）。値は下の表にもあります。</title>';
    for (let v = 0; v <= 4; v++) {
      svg += '<line class="' + (v === 0 ? 'axis-line' : 'grid-line') + '" x1="' + m.l + '" x2="' + (m.l + pw) + '" y1="' + y(v) + '" y2="' + y(v) + '"></line>' +
        '<text x="' + (m.l - 8) + '" y="' + (y(v) + 4) + '" text-anchor="end" class="num">' + v.toFixed(1) + '</text>';
    }
    const refY = y(C.RULES.early3.gpa);
    // 棒（その学年のGPA）。値はツールチップと下の表で読めるので、棒には数値を付けない
    const pts = [];
    years.forEach((d, i) => {
      const cx = m.l + band * (i + 0.5);
      if (d.gpa != null) {
        const top = y(d.gpa), h = y(0) - top;
        svg += '<path class="bar" d="' + barPath(cx - bw / 2, top, bw, h) + '"></path>';
      }
      if (d.cumGpa != null) pts.push([cx, y(d.cumGpa), d]);
      svg += '<text x="' + cx + '" y="' + (H - 12) + '" text-anchor="middle">' + d.year + '年次</text>';
    });
    // 基準線（3年次卒業 GPA2.8）: 3年次卒業の設定のときだけ。棒の上、線の下
    if (showRef) svg += '<line class="ref-line" x1="' + m.l + '" x2="' + (m.l + pw) + '" y1="' + refY + '" y2="' + refY + '"></line>';
    let refLabelY = refY + 4;
    if (pts.length) {
      svg += '<path class="cum-line" d="' + pts.map((p, i) => (i ? 'L' : 'M') + p[0].toFixed(1) + ',' + p[1].toFixed(1)).join(' ') + '"></path>';
      pts.forEach((p) => { svg += '<circle class="cum-dot" cx="' + p[0] + '" cy="' + p[1] + '" r="4.5"></circle>'; });
      // 通算GPAの値は線の右端に1つだけ。基準線のラベルと重なるときは上下に振り分ける
      const last = pts[pts.length - 1];
      let cumLabelY = last[1] + 4;
      if (showRef && Math.abs(cumLabelY - refLabelY) < 16) {
        if (last[2].cumGpa >= C.RULES.early3.gpa) { cumLabelY = refY - 6; refLabelY = refY + 14; } else { cumLabelY = refY + 14; refLabelY = refY - 6; }
      }
      svg += '<line class="grid-line" x1="' + last[0] + '" x2="' + (m.l + pw + 2) + '" y1="' + last[1] + '" y2="' + last[1] + '" style="stroke-dasharray:2 3"></line>';
      svg += '<text class="value-label num" x="' + (m.l + pw + 6) + '" y="' + cumLabelY + '">通算 ' + last[2].cumGpa.toFixed(2) + '</text>';
    }
    if (showRef) svg += '<text class="ref-label" x="' + (m.l + pw + 6) + '" y="' + refLabelY + '">基準 ' + C.RULES.early3.gpa.toFixed(1) + '（3年次卒業）</text>';
    // ホバー・フォーカス用の当たり判定（学年の帯全体）
    years.forEach((d, i) => {
      const tip = { title: d.year + '年次（' + fyShort(d.year) + '）', rows: [
        ['bar', d.gpa != null ? d.gpa.toFixed(2) : '—', 'その学年のGPA'],
        ['line', d.cumGpa != null ? d.cumGpa.toFixed(2) : '—', '通算GPA（その学年まで）'],
        ['', d.credits + ' 単位', 'GPA対象の履修単位'],
        ['', fmt(d.gpt, 0), 'GPT（その学年）']
      ] };
      svg += '<rect class="hit" tabindex="0" x="' + (m.l + band * i) + '" y="' + m.t + '" width="' + band + '" height="' + ph + '" data-tip="' + esc(JSON.stringify(tip)) + '" aria-label="' + esc(tip.title + ' GPA ' + tip.rows[0][1] + ' 通算 ' + tip.rows[1][1]) + '"></rect>';
    });
    return svg + '</svg>';
  }
  function barPath(x, top, w, h) {
    if (h <= 0) return '';
    const r = Math.min(4, h, w / 2);
    return 'M' + x + ',' + (top + h) + ' V' + (top + r) + ' Q' + x + ',' + top + ' ' + (x + r) + ',' + top + ' H' + (x + w - r) + ' Q' + (x + w) + ',' + top + ' ' + (x + w) + ',' + (top + r) + ' V' + (top + h) + ' Z';
  }

  function viewGpa() {
    const G = R.gpa;
    const o = G.overall, p = G.projected;
    const pending = R.list.filter((c) => (c._level === 'enrolled' || c._level === 'planned') && L.countable(c) && c.source === 'kut' && !c.gpaExclude);
    const pendingCredits = pending.reduce((s, c) => s + c.credits, 0);
    const rem = ui.remCredits === '' ? pendingCredits : Number(ui.remCredits);
    const need = L.requiredAverageGp(o, rem, Number(ui.targetGpa));
    let needMsg;
    if (need == null) needMsg = '今後の単位数を入力してください。';
    else if (need > 4) needMsg = '今後すべてAAでも届きません（必要な平均GP ' + need.toFixed(2) + '）。';
    else if (need <= 0) needMsg = 'すでに目標を上回っています（今後の成績がすべてFでも維持）。';
    else needMsg = '今後 ' + rem + ' 単位で平均GP ' + need.toFixed(2) + ' 以上が必要です（AA=4, A=3, B=2, C=1）。';

    const hasExp = G.expected.count > 0;
    const expHint = '履修中・履修予定の科目に予想成績を入れると計算します';
    const tiles = '<div class="tiles tiles--4">' +
      '<div class="tile"><div class="tile__label">GPA</div><div class="tile__value num">' + fmt(o.gpa) + '</div>' +
      '<div class="tile__note">Σ(単位数×GP) ÷ Σ(履修単位数)。対象 ' + o.credits + ' 単位（不合格を含む）</div></div>' +
      '<div class="tile"><div class="tile__label">予想GPA</div><div class="tile__value num">' + (hasExp ? fmt(p.gpa) + '<small>' + gpaDelta(p.gpa, o.gpa) + '</small>' : '—') + '</div>' +
      '<div class="tile__note">' + (hasExp ? expectedNote(G.expected) + '。対象 ' + p.credits + ' 単位' : expHint) + '</div></div>' +
      '<div class="tile"><div class="tile__label">GPT</div><div class="tile__value num">' + fmt(o.gpt, 0) + '</div>' +
      '<div class="tile__note">Σ(単位数×GP)。GPAの分子にあたる値</div></div>' +
      '<div class="tile"><div class="tile__label">予想GPT</div><div class="tile__value num">' + (hasExp ? fmt(p.gpt, 0) + '<small>' + gptDelta(p.gpt, o.gpt) + '</small>' : '—') + '</div>' +
      '<div class="tile__note">' + (hasExp ? expectedNote(G.expected) : expHint) + '</div></div>' +
      '</div>';

    const chartCard = '<section class="card"><div class="card__head"><div><h2 class="card__title">学年ごとのGPA</h2><p class="card__desc">棒はその学年のGPA、線はその学年までの通算GPA。' + (state.settings.gradMode === '3' ? '点線は3年次卒業の基準（3年次終了時GPA' + C.RULES.early3.gpa.toFixed(1) + '以上）。' : '') + '</p></div>' +
      '<div class="legend"><span class="legend__item"><span class="swatch swatch--bar"></span>その学年のGPA</span><span class="legend__item"><span class="swatch swatch--line"></span>通算GPA（その学年まで）</span></div></div>' +
      gpaChart(G.years, state.settings.gradMode === '3') +
      '<div class="table-wrap" style="margin-top:12px"><table class="table"><thead><tr><th>学年</th><th>年度</th><th class="num">GPA</th><th class="num">通算GPA</th><th class="num">GPT</th><th class="num">通算GPT</th><th class="num">GPA対象単位</th><th class="num">修得単位</th></tr></thead><tbody>' +
      G.years.map((d) => '<tr><td class="nowrap">' + d.year + '年次</td><td class="nowrap">' + esc(L.fiscalYearLabel(d.year)) + '</td><td class="num">' + fmt(d.gpa) + '</td><td class="num">' + fmt(d.cumGpa) + '</td><td class="num">' + fmt(d.gpt, 0) + '</td><td class="num">' + fmt(d.cumGpt, 0) + '</td><td class="num">' + d.credits + '</td><td class="num">' + d.earned + '</td></tr>').join('') +
      '</tbody></table></div></section>';

    const termCard = '<section class="card"><div class="card__head"><h2 class="card__title">時期ごとのGPA</h2></div>' +
      (G.terms.length ? '<div class="table-wrap table-scroll"><table class="table"><thead><tr><th>学年</th><th>時期</th><th class="num">GPA</th><th class="num">GPT</th><th class="num">対象単位</th></tr></thead><tbody>' +
        G.terms.map((t) => '<tr><td>' + t.year + '年次</td><td>' + esc(TERM_LABEL(t.term)) + '</td><td class="num">' + fmt(t.gpa) + '</td><td class="num">' + fmt(t.gpt, 0) + '</td><td class="num">' + t.credits + '</td></tr>').join('') +
        '</tbody></table></div>' : '<p class="empty">成績が入力された科目がありません。</p>') + '</section>';

    // 成績分布
    const dist = {};
    GRADE_KEYS.forEach((g) => { dist[g] = { n: 0, cr: 0 }; });
    R.list.forEach((c) => { if (c._level === 'earned' || c._level === 'failed') { const g = c._effGrade; if (dist[g]) { dist[g].n++; dist[g].cr += c.credits; } } });
    const distCard = '<section class="card"><div class="card__head"><h2 class="card__title">成績の分布</h2></div>' +
      '<div class="table-wrap"><table class="table"><thead><tr><th>評価</th><th class="num">GP</th><th class="num">科目数</th><th class="num">単位数</th><th>基準</th></tr></thead><tbody>' +
      GRADE_KEYS.map((g) => '<tr><td><strong>' + g + '</strong></td><td class="num">' + (C.GRADES[g].gp == null ? '—' : C.GRADES[g].gp) + '</td><td class="num">' + dist[g].n + '</td><td class="num">' + dist[g].cr + '</td><td class="small muted">' + esc(C.GRADES[g].label) + '</td></tr>').join('') +
      '</tbody></table></div></section>';

    const targetCard = '<section class="card"><div class="card__head"><div><h2 class="card__title">目標GPAの計算</h2><p class="card__desc">今後のGPA対象単位で、平均いくつのGPが必要かを計算します。</p></div></div>' +
      '<div class="toolbar"><label class="field"><span>目標GPA</span><input class="input" type="number" min="0" max="4" step="0.1" data-ui="targetGpa" value="' + esc(ui.targetGpa) + '"></label>' +
      '<label class="field"><span>今後のGPA対象単位</span><input class="input" type="number" min="0" max="200" step="1" data-ui="remCredits" value="' + esc(ui.remCredits) + '" placeholder="' + pendingCredits + '"></label></div>' +
      '<p style="margin:0"><strong>' + esc(needMsg) + '</strong></p>' +
      '<p class="small muted" style="margin:6px 0 0">空欄のときは、履修中・履修予定の科目（GPA対象）の合計 ' + pendingCredits + ' 単位で計算します。</p></section>';

    const simRows = pending.sort((a, b) => L.orderKey(a) - L.orderKey(b)).map((c) => '<tr><td>' + esc(c.name) + '</td><td>' + c.year + '年次 ' + esc(TERM_LABEL(c.term)) + '</td><td class="center num">' + c.credits + '</td><td>' + badge(STATE_BADGE[c._level][0], STATE_BADGE[c._level][1]) + '</td>' +
      '<td><select class="select compact" data-uid="' + esc(c.uid) + '" data-field="expectedGrade" aria-label="予想成績">' + options([['', '—']].concat(EXPECT_KEYS.map((g) => [g, g])), c.expectedGrade) + '</select></td></tr>').join('');
    const simCard = '<section class="card"><div class="card__head"><div><h2 class="card__title">予想成績でシミュレーション</h2><p class="card__desc">履修中・履修予定の科目に予想成績を入れると「予想GPA」に反映されます（ダッシュボードと「登録した科目」にも表示）。</p></div></div>' +
      (pending.length ? '<div class="table-wrap table-scroll"><table class="table"><thead><tr><th>科目名</th><th>時期</th><th class="center">単位</th><th>状態</th><th>予想成績</th></tr></thead><tbody>' + simRows + '</tbody></table></div>' : '<p class="empty">履修中・履修予定の科目がありません。</p>') + '</section>';

    const eg = R.early;
    const okb = (ok) => ok ? badge('done', '満たす') : badge('short', '未達');
    const threeCredits = eg.three.creditsOk.earned ? badge('done', '満たす') : eg.three.creditsOk.planned ? badge('planned', '計画上は満たす') : badge('short', '未達');
    const halfCredits = eg.threeHalf.creditsOk.earned ? badge('done', '満たす') : eg.threeHalf.creditsOk.planned ? badge('planned', '計画上は満たす') : badge('short', '未達');
    const bs = eg.threeHalf.bachelorSpecial;
    const cond = (b, text, note) => '<li class="cond">' + b + '<div><div>' + esc(text) + '</div>' + (note ? '<div class="small muted">' + esc(note) + '</div>' : '') + '</div></li>';
    const mode = state.settings.gradMode;
    const threeSection = '<ul class="cond-list">' +
      cond(eg.three.gradSchool ? badge('done', '予定あり') : badge('none', '未設定'), '本学大学院に進学すること', eg.three.gradSchool ? '' : '「設定・データ」で大学院進学予定を選べます') +
      cond(threeCredits, '3年次終了までに卒業に必要な単位を修得', '3年次までの単位: 修得 ' + eg.three.credits.earned + '・履修予定を含め ' + eg.three.credits.planned + '（各区分の最低単位も必要）') +
      cond(okb(eg.three.gpaOk), '3年次終了時のGPAが' + C.RULES.early3.gpa.toFixed(1) + '以上', '3年次までのGPA: 現在 ' + fmt(eg.three.gpa) + '・予想成績を含めて ' + fmt(eg.three.gpaProjected)) +
      '</ul>';
    const halfSection = '<ul class="cond-list">' +
      cond(halfCredits, '3年次終了までに' + C.RULES.early35.credits + '単位以上を修得', '修得 ' + eg.threeHalf.credits.earned + '・履修予定を含め ' + eg.threeHalf.credits.planned) +
      cond(badge(STATE_BADGE[bs][0], STATE_BADGE[bs][1]), '学士特別研究（4単位）に合格', '必ず履修登録してください') +
      '</ul>';
    // 早期卒業の条件は、設定の卒業予定が早期卒業のときだけ（その方式の条件だけ）表示する
    const earlyCard = L.isEarlyMode(mode)
      ? '<section class="card"><div class="card__head"><div><h2 class="card__title">' + esc(GRAD_MODE_LABEL[mode]) + 'の条件</h2><p class="card__desc">3年次までの科目で計算します（転入学生・再入学生は対象外）。詳細は学則第59条・早期卒業に関する規程。申請書類の提出が必要です（時期・方法はポータルで連絡）。</p></div></div>' +
        (mode === '3' ? threeSection : halfSection) + '</section>'
      : '';

    const note = '<section class="card"><h2 class="card__title">計算のルール</h2><ul class="small muted" style="margin:8px 0 0;padding-left:18px">' +
      '<li>成績評価: AA=4、A=3、B=2、C=1、F=0。T（認定）・I（保留）・W（履修の取消）はGPAに含めません。</li>' +
      '<li>GPAの対象は「本学が提供する卒業要件に係る科目」です。卒業要件外の科目、放送大学・単位互換・既修得単位の認定などの科目は除いています（科目ごとに「GPA対象外」を付けることもできます）。</li>' +
      '<li>不合格（F）の科目は分母に含みます。同じ科目を再履修して合格すると、従前のF評価はWになり、GPAから外れます。</li>' +
      '<li>GPTは学生便覧に定義がないため、一般的な定義「GPT = Σ(単位数×GP)」（GPAの分子）で計算しています。ポータルの表示と定義が異なる場合は教えてください。</li></ul></section>';

    return '<div class="stack">' + tiles + '<div class="grid grid-main">' + chartCard + '<div class="stack">' + targetCard + earlyCard + '</div></div>' +
      '<div class="grid grid-2">' + simCard + '<div class="stack">' + termCard + distCard + '</div></div>' + note + '</div>';
  }

  // ===================== 設定・データ =====================
  function viewSettings() {
    const s = state.settings;
    const auto = L.currentGrade({});
    const settings = '<section class="card"><div class="card__head"><h2 class="card__title">設定</h2></div><div class="form-grid">' +
      majorFields(s) +
      '<label class="field"><span>卒業予定</span><select class="select" data-setting="gradMode">' + options([['4', '4年で卒業'], ['3.5', '3年次半卒業'], ['3', '3年次卒業']], s.gradMode) + '</select></label>' +
      '<label class="field"><span>現在の学年</span><select class="select" data-setting="currentYear">' + options([['', '自動（今日の日付から: ' + auto + '年次）']].concat([1, 2, 3, 4, 5, 6].map((y) => [String(y), y + '年次'])), s.currentYear) + '</select></label>' +
      '</div><label class="check" style="margin-top:12px"><input type="checkbox" data-setting="gradSchool"' + (s.gradSchool ? ' checked' : '') + '>本学大学院（修士課程）に進学予定（3年次卒業の条件）</label>' +
      '<p class="small muted" style="margin:8px 0 0">休学した期間は在学期間に算入されません。休学・留年した場合は「現在の学年」を手動で合わせてください。</p></section>';

    const data = '<section class="card"><div class="card__head"><div><h2 class="card__title">データの保存・移行</h2>' +
      '<p class="card__desc">データはこのブラウザ内（localStorage）に自動保存されます。別のPCやブラウザで使うとき、念のためのバックアップには「書き出し」を使ってください。</p></div></div>' +
      '<div class="btn-row"><button type="button" class="btn btn--primary" data-action="export-json">JSONで書き出し</button>' +
      '<button type="button" class="btn" data-action="import-json">JSONを読み込み</button>' +
      '<button type="button" class="btn" data-action="export-csv">CSVで書き出し（Excel用）</button></div>' +
      '<div class="btn-row" style="margin-top:12px"><button type="button" class="btn" data-action="load-sample">サンプルデータを読み込む</button>' +
      '<button type="button" class="btn btn--danger" data-action="clear-all">すべてのデータを削除</button></div>' +
      '<p class="small muted" style="margin:8px 0 0">サンプルデータは架空の履修例です（読み込むと今のデータは置き換わります）。登録数: ' + state.courses.length + ' 科目</p></section>';

    const rules = C.RULES;
    const ruleCard = '<section class="card"><div class="card__head"><h2 class="card__title">このツールが使っている規定（令和7年度入学・データ＆イノベーション学群）</h2></div>' +
      '<dl class="kv">' +
      '<dt>卒業要件</dt><dd>4年以上在学し、124単位以上（人文・社会科学等科目10、自然科学等科目12、工学系共通科目12、専門科目60 を含む）</dd>' +
      '<dt>他学群専門科目</dt><dd>16単位まで卒業要件に算入（専門科目60単位には含まない。年間48単位の上限には含む）</dd>' +
      '<dt>年間履修上限</dt><dd>48単位（卒業要件外科目・教職・学芸員の科目は含まない）</dd>' +
      '<dt>単位互換</dt><dd>卒業要件への算入は高知大学・高知県立大学 各8単位、放送大学 4単位まで。放送大学科目は卒業までに2科目まで</dd>' +
      '<dt>専攻</dt><dd>AI・データサイエンス専攻／デジタルイノベーション専攻。2年次終了時に60単位以上なら3年次第1クォータに配属。60単位未満の場合は、60単位以上になったクォータの末に配属できる</dd>' +
      '<dt>専攻修了</dt><dd>○印の科目で ①工学系共通・専門基礎 16、②専門発展 10、③専攻領域 16 単位以上。※印は履修登録必須、★印（卒業研究・学士特別研究）は修得必須</dd>' +
      '<dt>副専攻</dt><dd>専攻修了を前提に、副専攻とする専攻の①②の最低単位を満たすこと</dd>' +
      '<dt>早期卒業</dt><dd>3年次卒業: 本学大学院進学・3年次終了時に卒業要件単位・GPA2.8以上。3年次半卒業: 3年次終了時120単位以上・学士特別研究合格</dd>' +
      '<dt>学位</dt><dd>' + esc(rules.degree) + '</dd>' +
      '</dl>' +
      '<h3 class="section-title">出典</h3><ul class="small" style="margin:0;padding-left:18px">' +
      '<li><a href="https://sites.google.com/kochi-tech.ac.jp/kut-studenthandbook/%E5%AD%A6%E7%94%9F%E4%BE%BF%E8%A6%A7%E4%BB%A4%E5%92%8C%E5%B9%B4%E5%BA%A6" target="_blank" rel="noopener">高知工科大学 学生便覧（令和5～8年度）</a>（卒業 R6-8、R7専攻・副専攻制度、履修、授業）</li>' +
      '<li>令和7年度 授業科目表・専攻修了要件表（冊子 P26～27、P35～36）</li>' +
      '<li><a href="https://www.kppuc.ac.jp/regulations/rule/614.html" target="_blank" rel="noopener">専攻及び副専攻に関する取扱要領</a>（令和8年4月1日改正、令和7年度入学生から適用）: 専攻配属の条件、修了証明書</li>' +
      '<li>令和7年度 学生便覧の修正について（2025/8/20）: データ＆イノベーション学群に関係する修正はありません</li>' +
      '<li>冊子以降の変更（利用者からの連絡）: IoT概論を専門基礎科目から工学系共通科目へ変更</li></ul>' +
      '<h3 class="section-title">注意</h3><ul class="small muted" style="margin:0;padding-left:18px">' +
      '<li>冊子（令和7年度）の発行後に決まった科目の新設・廃止は反映していません（利用者から連絡のあったIoT概論を除く）。一覧にない科目は「一覧にない科目を追加」から登録してください。</li>' +
      '<li>専攻と副専攻で同じ科目を二重に数えてよいか、3年次半卒業で卒業研究をどう扱うかなどは便覧や取扱要領に明記がないため、教務課に確認してください。</li>' +
      '<li>GPTは一般的な定義（Σ(単位数×GP)）で計算しています。</li></ul></section>';

    return '<div class="stack"><div class="grid grid-2">' + settings + data + '</div>' + ruleCard + '</div>';
  }

  const VIEWS = { dashboard: viewDashboard, add: viewAdd, list: viewList, plan: viewPlan, major: viewMajor, gpa: viewGpa, settings: viewSettings };

  // ===================== 描画 =====================
  function compute() { R = L.computeAll(state); }
  function render() {
    compute();
    renderHeader();
    $('#main').innerHTML = VIEWS[ui.tab]();
    if (ui.tab === 'plan') setupPlanScroll();
  }

  // ===================== 履修計画表の横スクロール =====================
  /** はみ出しの有無でボタン・ヒントを出し分け、端ではボタンを無効にする */
  function updatePlanNav() {
    const wrap = $('.plan-wrap');
    const nav = $('.plan-nav');
    if (!wrap || !nav) return;
    const max = wrap.scrollWidth - wrap.clientWidth;
    const over = max > 1;
    nav.hidden = !over;
    wrap.classList.toggle('is-overflow', over);
    wrap.classList.toggle('is-scrolled', over && wrap.scrollLeft > 0);
    nav.querySelector('[data-dir="-1"]').disabled = wrap.scrollLeft <= 0;
    nav.querySelector('[data-dir="1"]').disabled = wrap.scrollLeft >= max - 1;
  }
  /** 描画し直しても横位置を保ち、マウスのドラッグでも動かせるようにする */
  function setupPlanScroll() {
    const wrap = $('.plan-wrap');
    if (!wrap) return;
    wrap.scrollLeft = ui.planScrollLeft || 0;
    updatePlanNav();
    wrap.addEventListener('scroll', () => { ui.planScrollLeft = wrap.scrollLeft; updatePlanNav(); }, { passive: true });
    let drag = null;
    wrap.addEventListener('pointerdown', (e) => {
      if (e.pointerType !== 'mouse' || e.button !== 0 || !wrap.classList.contains('is-overflow')) return;
      drag = { id: e.pointerId, x: e.clientX, left: wrap.scrollLeft, moved: false };
    });
    wrap.addEventListener('pointermove', (e) => {
      if (!drag || e.pointerId !== drag.id) return;
      const dx = e.clientX - drag.x;
      if (!drag.moved && Math.abs(dx) > 4) {
        drag.moved = true;
        wrap.classList.add('is-dragging');
        try { wrap.setPointerCapture(drag.id); } catch (err) { /* 捕捉できなくてもドラッグは続ける */ }
        const sel = window.getSelection && window.getSelection();
        if (sel) sel.removeAllRanges();
      }
      if (drag.moved) wrap.scrollLeft = drag.left - dx;
    });
    const end = () => { if (drag && drag.moved) wrap.classList.remove('is-dragging'); drag = null; };
    wrap.addEventListener('pointerup', end);
    wrap.addEventListener('pointercancel', end);
  }
  /** ボタンで、見えている幅のおよそ8割ずつ動かす（学年の列のぶんは除く） */
  function scrollPlan(dir) {
    const wrap = $('.plan-wrap');
    if (!wrap) return;
    const yearCol = $('.plan__year');
    const step = Math.max(120, (wrap.clientWidth - (yearCol ? yearCol.offsetWidth : 0)) * 0.8);
    const reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    wrap.scrollBy({ left: dir * step, behavior: reduce ? 'auto' : 'smooth' });
  }
  function refreshCatalog() {
    compute();
    renderHeader();
    const body = $('#catalog-body');
    if (body) body.innerHTML = catalogRows();
  }
  function setTab(tab, focus) {
    ui.tab = TABS.indexOf(tab) >= 0 ? tab : 'dashboard';
    if (location.hash !== '#' + ui.tab) history.replaceState(null, '', '#' + ui.tab);
    render();
    window.scrollTo(0, 0);
    if (focus) $('#main').focus({ preventScroll: true });
  }

  // ===================== データの書き出し・読み込み =====================
  function download(filename, text, type) {
    const blob = new Blob([text], { type: type });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  }
  function stamp() {
    const d = new Date();
    return d.getFullYear() + String(d.getMonth() + 1).padStart(2, '0') + String(d.getDate()).padStart(2, '0');
  }
  function exportCsv() {
    const head = ['学年', '年度', '時期', '科目名', '単位数', '区分', '小区分', '状態', '成績', '予想成績', '開講元', '卒業要件外', 'AI・DS専攻', 'DI専攻', 'メモ'];
    const q = (v) => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"';
    const rows = R.list.slice().sort((a, b) => L.orderKey(a) - L.orderKey(b)).map((c) => [
      c.year, C.RULES.admissionYear + c.year - 1, TERM_LABEL(c.term), c.name, c.credits,
      (C.CATEGORIES[c.cat] || C.CATEGORIES.other).label, (C.CATEGORIES[c.cat] || C.CATEGORIES.other).subs[c.sub] || '',
      STATUS_LABEL[c.status], c.status === 'graded' ? c.grade : '', c.expectedGrade, C.SOURCES[c.source], c.outside ? '○' : '',
      c._cat && c._cat.marks.ai ? MARK_LABEL[c._cat.marks.ai] : '', c._cat && c._cat.marks.di ? MARK_LABEL[c._cat.marks.di] : '', c.memo
    ].map(q).join(','));
    download('rishuu-keikaku-' + stamp() + '.csv', '﻿' + [head.map(q).join(',')].concat(rows).join('\r\n'), 'text/csv;charset=utf-8');
  }
  function importJson(file) {
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const data = JSON.parse(String(reader.result));
        const next = sanitize(data);
        if (!window.confirm('読み込むと今のデータ（' + state.courses.length + ' 科目）は置き換わります。読み込んだファイルには ' + next.courses.length + ' 科目あります。続けますか？')) return;
        state = next;
        save();
        render();
        toast(next.courses.length + ' 科目を読み込みました');
      } catch (e) {
        toast('読み込めませんでした（JSONファイルを選んでください）');
      }
    };
    reader.readAsText(file);
  }

  function sampleState() {
    // 架空の履修例（2年次の途中を想定）
    const g = (name, year, term, grade) => ({ catalogId: name, name, year, term, status: 'graded', grade });
    const e = (name, year, term) => ({ catalogId: name, name, year, term, status: 'enrolled' });
    const p = (name, year, term) => ({ catalogId: name, name, year, term, status: 'planned' });
    const list = [
      g('日本国憲法', 1, '1Q', 'A'), g('English 1', 1, '1Q', 'B'), g('数学1', 1, '1Q', 'A'), g('コンピュータリテラシー', 1, '1Q', 'AA'),
      g('データ＆イノベーション概論', 1, '1Q', 'AA'), g('先端デジタル価値創造', 1, '1Q', 'A'), g('情報ネットワーク基礎', 1, '1Q', 'B'),
      g('English 2', 1, '2Q', 'B'), g('数学2', 1, '2Q', 'B'), g('データサイエンスリテラシー', 1, '2Q', 'A'), g('簿記・会計', 1, '2Q', 'B'),
      g('ICT概論', 1, '2Q', 'A'), g('経営学基礎', 1, '2Q', 'A'),
      g('データ工学のための数学基礎', 1, '3Q', 'B'), g('情報科学基礎', 1, '3Q', 'A'), g('コンピュータシステム', 1, '3Q', 'B'),
      g('データサイエンスの基礎', 1, '3Q', 'A'), g('基礎心理学', 1, '3Q', 'A'), g('経済学基礎', 1, '3Q', 'B'),
      g('Advanced English 1', 1, '4Q', 'C'), g('微分積分学1', 1, '4Q', 'F'), g('イノベーションの倫理', 1, '4Q', 'A'), g('ITビジネス・マーケティング入門', 1, '4Q', 'AA'),
      g('材料力学', 1, '4Q', 'C'),
      g('Reading Workshop', 2, '1Q', 'B'), g('データ工学のための数学1', 2, '1Q', 'B'), g('インターネットシステム', 2, '1Q', 'A'), g('IoT概論', 2, '1Q', 'A'),
      g('統計モデル', 2, '1Q', 'A'), g('電気回路基礎', 2, '1Q', 'C'),
      g('English Communication', 2, '2Q', 'B'), g('微分積分学1', 2, '2Q', 'B'), g('経営管理論', 2, '2Q', 'A'), g('人工知能と計算知能', 2, '2Q', 'AA'),
      g('計測基礎', 2, '2Q', 'B'), g('哲学', 2, '2Q', 'A'),
      e('DXのケーススタディ1', 2, '3Q'), e('データサイエンスの実践', 2, '3Q'), e('イノベーション創出', 2, '3Q'), e('社会心理学', 2, '3Q'), e('ビジネス英語基礎', 2, '3Q'),
      p('DXのケーススタディ2', 2, '4Q'), p('データマイニング', 2, '4Q'), p('デジタルビジネス・トランスフォーメーション', 2, '4Q'),
      p('マネジメント構造論', 2, '4Q'), p('地球システムデザイン', 2, '4Q'),
      g('データ農業をやってみよう！IoPサマースクール', 2, '夏季集中', 'A'), p('次世代農業を感じてみよう！IoPスプリングスクール', 2, '冬季集中'),
      p('機械学習と深層学習', 3, '1Q'), p('ネットワークシステムとセキュリティ', 3, '1Q'), p('データ工学のための数学2', 3, '1Q'), p('地域DXの実践', 3, '1Q'),
      p('機械学習アドバンスト応用実習', 3, '2Q'), p('環境リモートセンシング', 3, '2Q'), p('空間情報学', 3, '2Q'), p('ビジネス英語', 3, '2Q'),
      p('AIヒューマンセンシング', 3, '3Q'), p('デジタルビジネスのフロンティア', 3, '3Q'), p('AIロボティックス', 3, '3Q'),
      p('社会システムデザイン', 3, '4Q'), p('知的財産権と特許', 3, '4Q'),
      p('卒業研究', 4, '通年'), p('工学概論', 4, '1Q')
    ];
    return sanitize({ settings: { major: 'ai', subMajor: '', gradMode: '4', gradSchool: false, currentYear: '' }, courses: list });
  }

  // ===================== ツールチップ =====================
  const tooltip = $('#tooltip');
  function showTip(el, x, y) {
    let data;
    try { data = JSON.parse(el.getAttribute('data-tip')); } catch (e) { return; }
    tooltip.replaceChildren();
    const t = document.createElement('div');
    t.className = 'tooltip__title';
    t.textContent = data.title;
    tooltip.appendChild(t);
    data.rows.forEach((r) => {
      const row = document.createElement('div');
      row.className = 'tooltip__row';
      if (r[0]) {
        const k = document.createElement('span');
        k.className = 'tooltip__key';
        k.style.borderColor = r[0] === 'bar' ? 'var(--lv-enrolled)' : 'var(--ink)';
        row.appendChild(k);
      } else {
        const k = document.createElement('span');
        k.style.width = '14px';
        row.appendChild(k);
      }
      const v = document.createElement('strong');
      v.textContent = r[1];
      const lab = document.createElement('span');
      lab.className = 'muted small';
      lab.textContent = r[2];
      row.appendChild(v);
      row.appendChild(lab);
      tooltip.appendChild(row);
    });
    tooltip.hidden = false;
    const rect = tooltip.getBoundingClientRect();
    let left = x + 14, top = y + 14;
    if (left + rect.width > window.innerWidth - 8) left = x - rect.width - 14;
    if (top + rect.height > window.innerHeight - 8) top = y - rect.height - 14;
    tooltip.style.left = Math.max(8, left) + 'px';
    tooltip.style.top = Math.max(8, top) + 'px';
  }
  function hideTip() { tooltip.hidden = true; }

  // ===================== イベント =====================
  document.addEventListener('click', (ev) => {
    const el = ev.target.closest('[data-action]');
    if (!el) return;
    const action = el.dataset.action;
    if (action === 'tab') { ev.preventDefault(); setTab(el.dataset.tab, true); return; }
    if (action === 'add-catalog') { addFromCatalog(el.dataset.id); refreshCatalog(); return; }
    if (action === 'plan-scroll') { scrollPlan(Number(el.dataset.dir)); return; }
    if (action === 'add-plan') {
      const cc = C.byId(el.dataset.id);
      if (!cc) return;
      const cg = Math.min(R.currentGrade, 6);
      const y = cc.years.find((v) => v >= cg) || cg;
      addFromCatalog(cc.id, { status: 'planned', year: clampYear(y), term: cc.special ? '通年' : (cc.term || 'その他') });
      render();
      return;
    }
    if (action === 'delete') {
      const c = state.courses.find((x) => x.uid === el.dataset.uid);
      if (c && window.confirm('「' + c.name + '」（' + c.year + '年次）を削除しますか？')) {
        state.courses = state.courses.filter((x) => x.uid !== c.uid);
        save();
        render();
      }
      return;
    }
    if (action === 'export-json') {
      download('rishuu-keikaku-' + stamp() + '.json', JSON.stringify(Object.assign({ app: 'kut-rishuu-keikaku', target: 'R7-DI', exportedAt: new Date().toISOString() }, state), null, 2), 'application/json');
      return;
    }
    if (action === 'import-json') { $('#import-file').click(); return; }
    if (action === 'export-csv') { exportCsv(); return; }
    if (action === 'load-sample') {
      if (state.courses.length && !window.confirm('サンプルデータを読み込むと、今のデータ（' + state.courses.length + ' 科目）は置き換わります。先に「JSONで書き出し」で保存しておくことをおすすめします。続けますか？')) return;
      state = sampleState();
      save();
      setTab('dashboard');
      toast('サンプルデータを読み込みました');
      return;
    }
    if (action === 'clear-all') {
      if (!window.confirm('登録したすべての科目と設定を削除します。元に戻せません。よろしいですか？')) return;
      state = defaultState();
      save();
      render();
      toast('すべてのデータを削除しました');
    }
  });

  document.addEventListener('change', (ev) => {
    const el = ev.target;
    if (el.id === 'import-file') {
      if (el.files && el.files[0]) importJson(el.files[0]);
      el.value = '';
      return;
    }
    if (el.form && el.form.id === 'custom-form' && el.name === 'status') {
      const fld = $('#custom-grade-field');
      if (fld) fld.innerHTML = customGradeField(el.value);
      return;
    }
    if (el.dataset.addId) {
      const id = el.dataset.addId;
      const f = el.dataset.addField;
      const o = ui.addRow[id] || (ui.addRow[id] = {});
      o[f] = f === 'year' ? clampYear(el.value) : el.value;
      // 学年・状態が変わると、状態の初期値や成績欄の有無が変わるので行を描き直す
      if (f === 'year' || f === 'status') refreshCatalogRow(id, f);
      return;
    }
    if (el.dataset.uid && el.dataset.field) {
      const c = state.courses.find((x) => x.uid === el.dataset.uid);
      if (!c) return;
      const f = el.dataset.field;
      if (f === 'year') c.year = clampYear(el.value);
      else if (f === 'credits') c.credits = Math.max(0, Math.min(20, Number(el.value) || 0));
      else if (f === 'grade') {
        if (c.status !== 'graded') return; // 成績は「履修済み」の科目だけ
        c.grade = el.value;
      } else if (f === 'expectedGrade') {
        if (c.status === 'graded') return; // 予想成績は履修中・履修予定の科目だけ
        c.expectedGrade = el.value;
      } else if (f === 'status') {
        c.status = el.value;
        if (el.value !== 'graded') c.grade = '';
      } else c[f] = el.value;
      save();
      render();
      return;
    }
    if (el.dataset.setting) {
      const k = el.dataset.setting;
      state.settings[k] = el.type === 'checkbox' ? el.checked : el.value;
      if (k === 'major' && (state.settings.subMajor === state.settings.major || L.skipsMajor(state.settings))) state.settings.subMajor = '';
      save();
      render();
      return;
    }
    if (el.dataset.ui) {
      const k = el.dataset.ui;
      ui[k] = el.type === 'checkbox' ? el.checked : el.value;
      if (['catFilter', 'markFilter', 'hideTaken'].indexOf(k) >= 0) { refreshCatalog(); return; }
      if (k === 'search') return;
      render();
    }
  });

  document.addEventListener('input', (ev) => {
    const el = ev.target;
    if (el.dataset && el.dataset.ui === 'search') {
      ui.search = el.value;
      const body = $('#catalog-body');
      if (body) body.innerHTML = catalogRows();
    }
  });

  document.addEventListener('submit', (ev) => {
    if (ev.target.id !== 'custom-form') return;
    ev.preventDefault();
    const f = ev.target.elements;
    const val = (k) => f.namedItem(k).value;
    const name = val('name').trim();
    if (!name) return;
    const [cat, sub] = val('cat').split('.');
    const status = val('status');
    const g = val('grade');
    const rec = normalizeCourse({
      catalogId: null, name, credits: val('credits'), cat, sub, year: val('year'), term: val('term'),
      status, grade: status === 'graded' ? g : '', expectedGrade: status === 'graded' ? '' : g,
      source: val('source'), outside: f.namedItem('outside').checked, memo: val('memo')
    });
    state.courses.push(rec);
    save();
    compute();
    renderHeader();
    f.namedItem('name').value = '';
    f.namedItem('memo').value = '';
    toast('「' + rec.name + '」を追加しました（' + rec.year + '年次・' + STATUS_LABEL[rec.status] + (rec.grade ? ' ' + rec.grade : '') + (rec.expectedGrade ? ' 予想' + rec.expectedGrade : '') + '）');
  });

  document.addEventListener('pointermove', (ev) => {
    const el = ev.target.closest && ev.target.closest('[data-tip]');
    if (el) showTip(el, ev.clientX, ev.clientY); else if (!tooltip.hidden) hideTip();
  });
  document.addEventListener('focusin', (ev) => {
    const el = ev.target.closest && ev.target.closest('[data-tip]');
    if (el) { const r = el.getBoundingClientRect(); showTip(el, r.left + r.width / 2, r.top + 20); }
  });
  document.addEventListener('focusout', hideTip);
  window.addEventListener('scroll', hideTip, { passive: true });
  // 画面幅が変わったら、計画表のはみ出しを判定し直す
  let resizeTimer = 0;
  window.addEventListener('resize', () => { clearTimeout(resizeTimer); resizeTimer = setTimeout(updatePlanNav, 120); });

  window.addEventListener('hashchange', () => {
    const t = location.hash.slice(1);
    if (t !== ui.tab && TABS.indexOf(t) >= 0) setTab(t);
  });
  // 他のタブで編集されたら反映
  window.addEventListener('storage', (ev) => {
    if (ev.key === STORE_KEY) { state = load(); render(); }
  });

  const initial = location.hash.slice(1);
  ui.tab = TABS.indexOf(initial) >= 0 ? initial : 'dashboard';
  render();
})();
