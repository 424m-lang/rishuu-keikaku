// 実行: node --test "tests/*.test.js"
const test = require('node:test');
const assert = require('node:assert/strict');
const CAT = require('../js/catalog.js');
const L = require('../js/logic.js');

let seq = 0;
function rec(name, opts) {
  const cc = CAT.byId(name);
  const o = opts || {};
  return Object.assign({
    uid: 'u' + (++seq),
    catalogId: cc ? cc.id : null,
    name,
    credits: cc ? cc.credits : 2,
    cat: cc ? cc.cat : 'other',
    sub: cc ? cc.sub : 'other',
    year: cc ? cc.years[0] : 1,
    term: '1Q',
    status: 'graded',
    grade: 'A',
    source: cc ? cc.source : 'kut',
    outside: cc ? cc.outside : false
  }, o);
}

test('授業科目表: 科目名が重複していない', () => {
  const names = CAT.COURSES.map((c) => c.name);
  assert.equal(new Set(names).size, names.length);
});

test('授業科目表: 卒業要件の区分別最低単位（令和6～8年度入学生 D&I）', () => {
  assert.equal(CAT.CATEGORIES.jinbun.min, 10);
  assert.equal(CAT.CATEGORIES.shizen.min, 12);
  assert.equal(CAT.CATEGORIES.kougaku.min, 12);
  assert.equal(CAT.CATEGORIES.senmon.min, 60);
  assert.equal(CAT.RULES.graduation.total, 124);
});

test('授業科目表: 正誤表の反映（共生のための技術者倫理は3年、スタディスキルズはD&I対象外）', () => {
  assert.deepEqual(CAT.byId('共生のための技術者倫理').years, [3]);
  assert.equal(CAT.byId('スタディスキルズ'), null);
  assert.equal(CAT.MAJORS.ai.label, 'AI・データサイエンス専攻');
  assert.equal(CAT.MAJORS.di.label, 'デジタルイノベーション専攻');
});

test('IoT概論は工学系共通科目（卒業要件は工学系共通12に算入、専攻修了は①に算入・※のまま）', () => {
  const cc = CAT.byId('IoT概論');
  assert.equal(cc.cat, 'kougaku');
  assert.equal(cc.sub, 'kougaku');
  assert.deepEqual(cc.marks, { ai: 'r', di: 'r' });
  const list = L.prepare([rec('IoT概論')]);
  const g = L.graduation(list);
  assert.equal(g.rows.find((r) => r.key === 'kougaku').earned, 2);
  assert.equal(g.rows.find((r) => r.key === 'senmon').earned, 0);
  for (const m of ['ai', 'di']) {
    const mp = L.majorProgress(list, m, '4');
    assert.equal(mp.groups.find((x) => x.key === 'group1').earned, 2);
    assert.ok(mp.regReq.some((r) => r.course.name === 'IoT概論'));
  }
});

test('GPA/GPT: 単位数で重み付けし、Fは分母に入り、Tは対象外', () => {
  const list = L.prepare([
    rec('日本国憲法', { grade: 'AA' }), // 2単位×4
    rec('人権問題と法律', { grade: 'C' }), // 1単位×1
    rec('哲学', { grade: 'F' }), // 2単位×0
    rec('English 1', { grade: 'T' }) // 対象外
  ]);
  const r = L.gpaInList(list);
  assert.equal(r.gpt, 9);
  assert.equal(r.credits, 5);
  assert.ok(Math.abs(r.gpa - 9 / 5) < 1e-9);
});

test('GPA: 再履修して合格すると従前のFはW扱いになる', () => {
  const list = L.prepare([
    rec('数学1', { year: 1, term: '1Q', grade: 'F' }),
    rec('数学1', { year: 2, term: '1Q', grade: 'B' })
  ]);
  const first = list.find((c) => c.year === 1);
  assert.equal(first._effGrade, 'W');
  const r = L.gpaInList(list);
  assert.equal(r.credits, 2);
  assert.equal(r.gpa, 2);
  // 単位は1回分だけ
  assert.equal(L.countCredits(list, ['earned']).total, 2);
});

test('GPA: 卒業要件外・放送大学・単位互換の科目は対象外', () => {
  const list = L.prepare([
    rec('キャリアセミナー', { grade: 'AA' }), // 卒業要件外
    rec('ドイツ語Ⅰ', { grade: 'AA' }), // 放送大学
    rec('自作科目', { grade: 'C', source: 'kochi_u', cat: 'jinbun', sub: 'kyouyou' }),
    rec('哲学', { grade: 'B' })
  ]);
  const r = L.gpaInList(list);
  assert.equal(r.credits, 2);
  assert.equal(r.gpa, 2);
});

test('卒業要件: 区分ごとの単位と総単位、卒業要件外は数えない', () => {
  const list = L.prepare([
    rec('日本国憲法'), rec('キャリアセミナー'), rec('数学基礎演習'), rec('数学1'), rec('材料力学'), rec('ICT概論'), rec('インターンシップ')
  ]);
  const g = L.graduation(list);
  const by = Object.fromEntries(g.rows.map((r) => [r.key, r.earned]));
  assert.equal(by.jinbun, 2);
  assert.equal(by.shizen, 2); // 数学基礎演習（D&Iは要件外）は除く
  assert.equal(by.kougaku, 2);
  assert.equal(by.senmon, 2); // インターンシップ（卒業要件に含まない）は除く
  assert.equal(g.total.earned, 8);
});

test('卒業要件: 他学群専門科目は16単位まで、専門60には含まれない', () => {
  const recs = [];
  for (let i = 0; i < 10; i++) recs.push(rec('他学群科目' + i, { cat: 'tagakugun', sub: 'tagakugun', credits: 2 }));
  const list = L.prepare(recs);
  const t = L.countCredits(list, ['earned']);
  assert.equal(t.byCat.tagakugun, 16);
  assert.equal(t.byCat.senmon, 0);
  assert.equal(t.total, 16);
  assert.equal(t.cutDetail.tagakugun, 4);
});

test('卒業要件: 段階（修得済み／履修中／履修予定）ごとに数える', () => {
  const list = L.prepare([
    rec('日本国憲法', { status: 'graded', grade: 'B' }),
    rec('哲学', { status: 'enrolled', grade: '' }),
    rec('倫理学', { status: 'planned', grade: '' }),
    rec('心理学', { status: 'graded', grade: 'F' })
  ]);
  const g = L.graduation(list);
  const j = g.rows.find((r) => r.key === 'jinbun');
  assert.equal(j.earned, 2);
  assert.equal(j.enrolled, 4);
  assert.equal(j.planned, 6);
  assert.equal(j.status, 'short');
});

test('専攻修了: ○印の科目だけを①②③に数え、※と★を判定する', () => {
  const ai = CAT.COURSES.filter((c) => c.marks.ai);
  // AI専攻の○印科目をすべて修得（学士特別研究を除く）
  const recs = ai.filter((c) => c.special !== 'bachelorSpecial').map((c) => rec(c.name, { year: c.years[0] }));
  const list = L.prepare(recs);
  const mp = L.majorProgress(list, 'ai', '4');
  assert.ok(mp.ok.earned);
  const g1 = mp.groups.find((g) => g.key === 'group1');
  // データサイエンスの基礎(2) + 専門基礎のAI○印(2×12=24)
  assert.equal(g1.earned, 26);
  // DI専攻にしか○が付かない科目はAIでは数えない
  const list2 = L.prepare([rec('社会資本マネジメント'), rec('財務・管理会計論')]);
  const mp2 = L.majorProgress(list2, 'ai', '4');
  assert.equal(mp2.groups.find((g) => g.key === 'group1').earned, 0);
  assert.equal(mp2.groups.find((g) => g.key === 'hatten').earned, 0);
  assert.equal(L.majorProgress(list2, 'di', '4').groups.find((g) => g.key === 'hatten').earned, 2);
});

test('専攻修了: 卒業研究が未修得なら修了にならない／履修登録必須は不合格でも登録済み扱い', () => {
  const ai = CAT.COURSES.filter((c) => c.marks.ai && !c.special);
  const recs = ai.map((c) => rec(c.name, { year: c.years[0] }));
  // ※科目の1つを不合格にする
  const reg = recs.find((r) => r.name === 'ICT概論');
  reg.grade = 'F';
  const list = L.prepare(recs);
  const mp = L.majorProgress(list, 'ai', '4');
  assert.equal(mp.ok.earned, false); // 卒業研究がない
  assert.equal(mp.regReq.find((r) => r.course.name === 'ICT概論').level, 'earned');
  const list2 = L.prepare(recs.concat([rec('卒業研究', { status: 'enrolled', grade: '' })]));
  const mp2 = L.majorProgress(list2, 'ai', '4');
  assert.equal(mp2.ok.earned, false);
  assert.equal(mp2.ok.enrolled, true);
});

test('専攻修了: 3年次半卒業では学士特別研究が★', () => {
  const mp = L.majorProgress(L.prepare([]), 'di', '3.5');
  assert.deepEqual(mp.stars.map((s) => s.course.name), ['学士特別研究']);
  const mp4 = L.majorProgress(L.prepare([]), 'di', '4');
  assert.deepEqual(mp4.stars.map((s) => s.course.name), ['卒業研究']);
});

test('年間履修上限: 48単位を超えると over、卒業要件外は含まない', () => {
  const recs = [];
  for (let i = 0; i < 24; i++) recs.push(rec('科目' + i, { year: 2, credits: 2, cat: 'senmon', sub: 'kiso' }));
  recs.push(rec('キャリアセミナー', { year: 2 }));
  let a = L.annualLoad(L.prepare(recs)).find((x) => x.year === 2);
  assert.equal(a.total, 48);
  assert.equal(a.over, false);
  recs.push(rec('追加', { year: 2, credits: 2, status: 'planned', grade: '' }));
  a = L.annualLoad(L.prepare(recs)).find((x) => x.year === 2);
  assert.equal(a.over, true);
});

const TERM_ORDER_EXPECTED = ['1Q', '2Q', '1学期', '夏季集中', '3Q', '4Q', '2学期', '冬季集中', '通年', 'その他'];

test('時期の並び: 1Q, 2Q, 1学期, 夏季集中, 3Q, 4Q, 2学期, 冬季集中, 通年, 未定', () => {
  assert.deepEqual(CAT.TERMS, TERM_ORDER_EXPECTED);
  const keys = TERM_ORDER_EXPECTED.map((term) => L.orderKey({ year: 2, term }));
  for (let i = 1; i < keys.length; i++) assert.ok(keys[i - 1] < keys[i], TERM_ORDER_EXPECTED[i - 1] + ' < ' + TERM_ORDER_EXPECTED[i]);
  // 学年をまたぐと、前の学年の「未定」より次の学年の1Qが後
  assert.ok(L.orderKey({ year: 2, term: 'その他' }) < L.orderKey({ year: 3, term: '1Q' }));
  // 以前の版の「集中」は通年と未定の間
  assert.ok(L.orderKey({ year: 2, term: '通年' }) < L.orderKey({ year: 2, term: '集中' }));
  assert.ok(L.orderKey({ year: 2, term: '集中' }) < L.orderKey({ year: 2, term: 'その他' }));
  assert.deepEqual(L.TERM_LIST, ['1Q', '2Q', '1学期', '夏季集中', '3Q', '4Q', '2学期', '冬季集中', '通年', '集中', 'その他']);
  assert.deepEqual(CAT.INTENSIVE_TERMS, ['夏季集中', '冬季集中']);
});

test('時期の並び: 学年内の科目はこの順に並ぶ（登録した順ではない）', () => {
  const shuffled = ['その他', '通年', '冬季集中', '2学期', '4Q', '3Q', '夏季集中', '1学期', '2Q', '1Q'];
  const list = L.prepare(shuffled.map((term, i) => rec('科目' + i, { year: 2, term })));
  assert.deepEqual(list.slice().sort((a, b) => L.orderKey(a) - L.orderKey(b)).map((c) => c.term), TERM_ORDER_EXPECTED);
});

test('時期ごとのGPA: 時期ごとに分けて、時期の並び順で集計する', () => {
  const list = L.prepare([
    rec('倫理学', { year: 2, term: '通年', grade: 'B' }),
    rec('哲学', { year: 2, term: '冬季集中', grade: 'C' }),
    rec('日本史概説', { year: 2, term: '2学期', grade: 'A' }),
    rec('心理学', { year: 2, term: '夏季集中', grade: 'AA' }),
    rec('西洋史概説', { year: 2, term: '1学期', grade: 'B' })
  ]);
  const terms = L.gpaReport(list).terms.filter((t) => t.year === 2);
  assert.deepEqual(terms.map((t) => [t.term, t.gpa]), [['1学期', 2], ['夏季集中', 4], ['2学期', 3], ['冬季集中', 1], ['通年', 2]]);
});

test('時期の名前: 以前の版の「前期・後期」は「1学期・2学期」として扱う', () => {
  assert.equal(CAT.TERMS.indexOf('前期'), -1);
  assert.equal(CAT.TERMS.indexOf('後期'), -1);
  const list = L.prepare([rec('心理学', { year: 2, term: '前期', grade: 'A' }), rec('哲学', { year: 2, term: '後期', grade: 'B' })]);
  assert.deepEqual(list.map((c) => c.term), ['1学期', '2学期']);
  assert.equal(L.orderKey({ year: 2, term: '前期' }), L.orderKey({ year: 2, term: '1学期' }));
  assert.equal(L.orderKey({ year: 2, term: '後期' }), L.orderKey({ year: 2, term: '2学期' }));
  const terms = L.gpaReport(list).terms.filter((t) => t.year === 2).map((t) => t.term);
  assert.deepEqual(terms, ['1学期', '2学期']);
});

test('成績: 履修中・履修予定の科目に成績が入っていても使わず、予想成績だけを使う', () => {
  const list = L.prepare([
    rec('心理学', { status: 'enrolled', grade: 'AA', expectedGrade: 'C' }),
    rec('哲学', { status: 'planned', grade: 'AA', expectedGrade: '' }),
    rec('倫理学', { status: 'graded', grade: 'B' })
  ]);
  assert.deepEqual(list.map((c) => c._level), ['enrolled', 'planned', 'earned']);
  assert.equal(L.gpaInList(list).gpa, 2); // 履修済みの倫理学(B)だけ
  assert.equal(L.gpaInList(list, null, { projected: true }).gpa, 1.5); // B と 予想C
  assert.equal(L.countCredits(list, ['earned']).total, 2);
});

test('集中講義: 同じ時期に2科目以上予定すると日程の確認を促し、旧「集中」は選び直しを促す', () => {
  const st = (courses) => L.computeAll({ settings: {}, courses }, new Date(2026, 11, 11)).advice.map((a) => a.title).join('\n');
  const two = st([rec('心理学', { year: 3, term: '夏季集中', status: 'planned', grade: '' }), rec('哲学', { year: 3, term: '夏季集中', status: 'planned', grade: '' })]);
  assert.match(two, /3年次 夏季集中に 2 科目/);
  const split = st([rec('心理学', { year: 3, term: '夏季集中', status: 'planned', grade: '' }), rec('哲学', { year: 3, term: '冬季集中', status: 'planned', grade: '' })]);
  assert.doesNotMatch(split, /日程が重ならないか/);
  assert.match(st([rec('心理学', { year: 3, term: '集中', status: 'planned', grade: '' })]), /夏季集中か冬季集中か/);
});

test('予想GPA: 予想成績がある学年だけ計算し、件数・単位数を数える', () => {
  const list = L.prepare([
    rec('日本国憲法', { year: 3, term: '1Q', grade: 'B' }), // 2単位×2
    rec('哲学', { year: 3, term: '3Q', status: 'enrolled', grade: '', expectedGrade: 'AA' }), // 2単位×4
    rec('倫理学', { year: 3, term: '4Q', status: 'planned', grade: '', expectedGrade: '' }), // 予想なし → 数えない
    rec('ドイツ語Ⅰ', { year: 3, term: '2Q', status: 'planned', grade: '', expectedGrade: 'AA' }), // 放送大学 → GPA対象外
    rec('卒業研究', { year: 4, term: '通年', status: 'planned', grade: '', expectedGrade: 'A' }), // 8単位×3
    rec('心理学', { year: 2, term: '1Q', grade: 'C' })
  ]);
  const G = L.gpaReport(list);
  assert.deepEqual(G.expected, { count: 2, credits: 10 });
  const y = (n) => G.years.find((v) => v.year === n);
  assert.equal(y(2).projGpa, null); // 予想成績なし
  assert.deepEqual(y(2).expected, { count: 0, credits: 0 });
  assert.equal(y(3).gpa, 2);
  assert.equal(y(3).projGpa, 3); // (4+8)/4
  assert.deepEqual(y(3).expected, { count: 1, credits: 2 });
  assert.equal(y(4).gpa, null);
  assert.equal(y(4).projGpa, 3);
  // 全体: 履修済み (C2+B4)/4=1.5、予想成績を含めて (2+4+8+24)/14
  assert.equal(G.overall.gpa, 1.5);
  assert.ok(Math.abs(G.projected.gpa - 38 / 14) < 1e-9);
});

test('目標GPAに必要な平均GP', () => {
  const v = L.requiredAverageGp({ gpt: 200, credits: 80 }, 40, 2.8);
  assert.ok(Math.abs(v - (2.8 * 120 - 200) / 40) < 1e-9);
});

test('現在の学年: 4月始まりで計算', () => {
  // 令和7年度（2025年度）入学: 2026年12月は2年次
  assert.equal(L.currentGrade({}, new Date(2026, 11, 11)), 2);
  assert.equal(L.currentGrade({}, new Date(2026, 2, 31)), 1);
  assert.equal(L.currentGrade({}, new Date(2026, 3, 1)), 2);
  assert.equal(L.currentGrade({}, new Date(2027, 3, 1)), 3);
  assert.equal(L.currentGrade({ currentYear: 4 }, new Date(2026, 11, 11)), 4);
});

test('computeAll: 例外なく結果とアドバイスを返す', () => {
  const r = L.computeAll({ settings: { major: 'ai', subMajor: 'di', gradMode: '4' }, courses: [rec('日本国憲法')] }, new Date(2026, 11, 11));
  assert.ok(Array.isArray(r.advice));
  assert.ok(r.advice.length > 0);
  assert.ok(r.subMajor);
});

test('早期卒業: 卒業予定が早期卒業のときだけ早期卒業の扱いになる', () => {
  assert.equal(L.isEarlyMode('4'), false);
  assert.equal(L.isEarlyMode(undefined), false);
  assert.equal(L.isEarlyMode('3'), true);
  assert.equal(L.isEarlyMode('3.5'), true);
});

test('早期卒業: 学士特別研究は3年次半卒業の設定のときだけ履修候補に出す', () => {
  const has = (arr) => arr.some((x) => (x.course || x).name === '学士特別研究');
  ['4', '3', undefined].forEach((mode) => {
    assert.equal(has(L.categoryCandidates([], 'senmon', 1, mode)), false, 'categoryCandidates ' + mode);
    assert.equal(has(L.majorCandidates([], 'ai', mode)), false, 'majorCandidates ' + mode);
  });
  assert.equal(has(L.categoryCandidates([], 'senmon', 1, '3.5')), true);
  assert.equal(has(L.majorCandidates([], 'ai', '3.5')), true);
  // 卒業研究はどの設定でも候補に出る
  assert.equal(L.categoryCandidates([], 'senmon', 1, '4').some((c) => c.name === '卒業研究'), true);
});

test('早期卒業: 4年で卒業の設定ではアドバイスに早期卒業の項目を出さない', () => {
  const text = (mode) => L.computeAll({ settings: { major: 'ai', gradMode: mode }, courses: [rec('日本国憲法')] }, new Date(2026, 11, 11))
    .advice.map((a) => a.title + ' ' + a.detail).join('\n');
  const t4 = text('4');
  assert.doesNotMatch(t4, /3年次卒業|3年次半卒業|学士特別研究|早期卒業/);
  assert.match(text('3'), /3年次卒業/);
  assert.match(text('3.5'), /3年次半卒業/);
});

test('科目を追加: 状態の初期値は学年から決める（前の学年=履修済み、今の学年=履修中、先の学年=履修予定）', () => {
  assert.equal(L.defaultStatusForYear(1, 3), 'graded');
  assert.equal(L.defaultStatusForYear(2, 3), 'graded');
  assert.equal(L.defaultStatusForYear(3, 3), 'enrolled');
  assert.equal(L.defaultStatusForYear(4, 3), 'planned');
  assert.equal(L.defaultStatusForYear(1, 1), 'enrolled');
});

test('入学年度: 令和7年度入学として年度を表示する', () => {
  assert.equal(CAT.RULES.admissionYear, 2025);
  assert.equal(CAT.RULES.admissionLabel, '令和7年度入学');
  assert.equal(L.fiscalYearLabel(1), '2025年度（令和7年度）');
  assert.equal(L.fiscalYearLabel(2), '2026年度（令和8年度）');
  assert.equal(L.fiscalYearLabel(4), '2028年度（令和10年度）');
});

test('授業科目表: 令和7年度の授業科目表の内容（令和6年度からの違い）', () => {
  const c = (n) => CAT.byId(n);
  assert.deepEqual([c('地域社会と法文化').years, c('地域社会と法文化').credits, c('地域社会と法文化').cat], [[3], 2, 'jinbun']);
  assert.deepEqual([c('現代生活論').years, c('現代生活論').credits, c('現代生活論').cat], [[3], 2, 'jinbun']);
  assert.deepEqual(c('応用化学概論').years, [1]);
  assert.equal(c('日本語').credits, 2);
  assert.equal(c('教職数学演習').outside, true);
  ['English Today', 'Exploring Rural Communities in Japan', '現代化学の基礎', 'ヒトの生物学', '教職数学演習1', '教職数学演習2']
    .forEach((n) => assert.equal(c(n), null, n + ' は令和7年度の表に無い'));
  // D&I学群の専攻名と専攻修了要件
  assert.deepEqual(Object.keys(CAT.MAJORS).map((k) => CAT.MAJORS[k].label), ['AI・データサイエンス専攻', 'デジタルイノベーション専攻']);
  assert.deepEqual(CAT.RULES.majorRequirement, { group1: 16, hatten: 10, ryouiki: 16 });
  // IoT概論は利用者からの連絡により工学系共通科目（冊子では専門基礎科目）
  assert.equal(c('IoT概論').cat, 'kougaku');
});

test('アドバイス: 今の学年より先の学年に履修済み・履修中の科目があれば確認を促す', () => {
  const titles = (courses) => L.computeAll({ settings: {}, courses }, new Date(2026, 11, 11)).advice.map((a) => a.title).join('\n');
  assert.match(titles([rec('心理学', { year: 3, grade: 'A' })]), /今の学年（2年次）より先の学年/);
  assert.match(titles([rec('哲学', { year: 3, status: 'enrolled', grade: '' })]), /今の学年（2年次）より先の学年/);
  assert.doesNotMatch(titles([rec('倫理学', { year: 3, status: 'planned', grade: '' }), rec('日本国憲法', { year: 1 })]), /より先の学年/);
});

test('授業科目表: 放送大学科目の開講時期は2学期（それ以外の科目は未設定）', () => {
  const houso = CAT.COURSES.filter((c) => c.source === 'houso');
  assert.ok(houso.length >= 7);
  houso.forEach((c) => assert.equal(c.term, '2学期', c.name));
  assert.ok(CAT.TERMS.indexOf('2学期') >= 0);
  assert.equal(CAT.byId('日本国憲法').term, null);
});

test('専攻修了を目指さない: 専攻のチェックとアドバイスを出さず、卒業要件とGPAはそのまま計算する', () => {
  const today = new Date(2026, 11, 24); // 2年次
  const courses = [rec('日本国憲法'), rec('IoT概論', { year: 2, grade: 'B' })];
  const run = (settings) => L.computeAll({ settings, courses }, today);
  const none = run({ major: L.NO_MAJOR, subMajor: 'di' });
  const ai = run({ major: 'ai' });
  const unset = run({ major: '' });

  // 卒業要件の区分名「専攻領域」は除き、専攻に関わるアドバイスだけを見る
  const aboutMajor = (a) => /専攻(?!領域)/.test(a.title);

  assert.equal(none.major, null);
  assert.equal(none.subMajor, null);
  assert.deepEqual(none.advice.filter(aboutMajor).map((a) => a.title), []);
  assert.ok(ai.advice.some(aboutMajor));
  assert.ok(unset.advice.some((a) => a.title === '専攻が未設定です'));
  assert.deepEqual(none.graduation, ai.graduation);
  assert.deepEqual(none.gpa, ai.gpa);
  // 卒業要件のアドバイスは残る
  assert.ok(none.advice.some((a) => /卒業に必要な総単位/.test(a.title)));
});

test('専攻修了を目指さない: 3年次半卒業で必要な学士特別研究の確認は残る', () => {
  const r = L.computeAll({ settings: { major: L.NO_MAJOR, gradMode: '3.5' }, courses: [rec('日本国憲法')] }, new Date(2026, 11, 24));
  assert.ok(r.advice.some((a) => /学士特別研究（4単位）の合格が必要/.test(a.title)));
});

test('専攻配属の条件: 60単位に届かないときは「選択できない」ではなく、配属が遅れることを知らせる', () => {
  const find = (courses) => L.computeAll({ settings: { major: 'ai' }, courses }, new Date(2026, 11, 24)).advice.find((a) => /専攻への配属|専攻配属の条件/.test(a.title));
  const big = (credits, opts) => rec('テスト科目' + credits, Object.assign({ credits, cat: 'senmon', sub: 'kiso', year: 1 }, opts));
  const short = find([big(59)]);
  assert.equal(short.level, 'warn');
  assert.match(short.detail, /60単位以上になったクォータの末に配属できます/);
  assert.doesNotMatch(short.title + short.detail, /選択できません/);
  const planned = find([big(40), big(20, { year: 2, status: 'planned', grade: '' })]);
  assert.equal(planned.level, 'info');
  assert.equal(find([big(60)]), undefined);
});
