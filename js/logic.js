/*
 * 履修データから卒業要件・専攻修了要件・GPA/GPT・年間履修単位などを計算するロジック。
 * 画面（app.js）から独立しているので、Node.js でもテストできる（tests/logic.test.js）。
 *
 * 履修データ1件の形:
 *   { uid, catalogId|null, name, credits, cat, sub, year(学年1-4), term('1Q'等),
 *     status: 'planned'(履修予定) | 'enrolled'(履修中) | 'graded'(履修済み),
 *     grade: 'AA'|'A'|'B'|'C'|'F'|'T'|'I'|'W' (status=graded のとき),
 *     expectedGrade: 予想成績（GPAシミュレーション用、任意）,
 *     source: 'kut'|'houso'|'kochi_u'|'kochi_pref'|'nintei', outside: 卒業要件外か, gpaExclude, memo }
 */
(function (root) {
  'use strict';

  const C = (typeof module !== 'undefined' && module.exports && typeof require === 'function')
    ? require('./catalog.js')
    : root.KUT_CATALOG;
  const { RULES, CATEGORIES, REQUIRED_CATS, MAJORS, GRADES, COURSES } = C;

  // 学年内の並び順は授業科目表データの TERMS の順（1Q, 2Q, 1学期, 夏季集中, 3Q, 4Q, 2学期, 冬季集中, 通年, 未定）
  // 以前の版の「集中」は通年と未定の間に置く
  const TERM_ORDER = {};
  C.TERMS.forEach((t, i) => { TERM_ORDER[t] = i + 1; });
  TERM_ORDER['集中'] = TERM_ORDER['通年'] + 0.5;
  const TERM_LIST = C.TERMS.slice(0, C.TERMS.indexOf('通年') + 1).concat(Object.keys(C.LEGACY_TERMS), C.TERMS.slice(C.TERMS.indexOf('通年') + 1));
  const LEVEL_RANK = { earned: 0, enrolled: 1, planned: 2 };
  const LV = {
    earned: ['earned'],
    enrolled: ['earned', 'enrolled'],
    planned: ['earned', 'enrolled', 'planned']
  };

  const num = (v) => { const n = Number(v); return Number.isFinite(n) ? n : 0; };
  /** 以前の版の時期名（前期・後期）を今の名前（1学期・2学期）に読み替える */
  const normTerm = (t) => C.TERM_ALIASES[t] || t;
  const orderKey = (c) => num(c.year || 9) * 100 + (TERM_ORDER[normTerm(c.term)] || C.TERMS.length + 1);
  const byOrder = (a, b) => orderKey(a) - orderKey(b);
  const isPass = (g) => !!(g && GRADES[g] && GRADES[g].pass);
  const courseKey = (c) => c.catalogId ? 'id:' + c.catalogId : 'name:' + String(c.name || '').trim();

  /** 卒業要件に算入できる科目か */
  function countable(c) {
    return !c.outside && c.cat !== 'gaigai';
  }

  /** 今の学年（入学年度と日付から。settings.currentYear があればそれを優先） */
  function currentGrade(settings, today) {
    if (settings && num(settings.currentYear) > 0) return num(settings.currentYear);
    const d = today || new Date();
    const fy = d.getMonth() >= 3 ? d.getFullYear() : d.getFullYear() - 1;
    return Math.max(1, fy - RULES.admissionYear + 1);
  }

  /** 学年 → 年度の表示（例: 1 → "2025年度（令和7年度）"） */
  function fiscalYearLabel(year) {
    const fy = RULES.admissionYear + num(year) - 1;
    return fy + '年度（令和' + (fy - 2018) + '年度）';
  }

  /**
   * 履修データに計算用の情報を付ける。
   *   _cat: 授業科目表の科目データ / _grade: 入力された成績 / _effGrade: 実効成績（再履修で合格した従前のFはW扱い）
   *   _level: earned(修得) | failed(不合格・保留・取消) | enrolled(履修中) | planned(予定) | dup(修得済み科目の重複)
   */
  function prepare(courses) {
    const list = (courses || []).map((c) => {
      const grade = c.status === 'graded' ? (c.grade || '') : '';
      return Object.assign({}, c, {
        credits: num(c.credits),
        year: num(c.year) || 1,
        term: normTerm(c.term),
        source: c.source || 'kut',
        _cat: C.byId(c.catalogId),
        _grade: grade,
        _effGrade: grade,
        _superseded: false,
        _dup: false
      });
    });

    // 同一科目の複数回履修: 合格より前のFはW（履修の取消）扱い、合格後の再登録は重複
    const groups = {};
    list.forEach((c) => { (groups[courseKey(c)] = groups[courseKey(c)] || []).push(c); });
    Object.values(groups).forEach((g) => {
      if (g.length < 2) return;
      g.sort(byOrder);
      const passIdx = g.findIndex((c) => isPass(c._grade));
      if (passIdx < 0) return;
      g.forEach((c, i) => {
        if (i < passIdx && c._grade === 'F') { c._effGrade = 'W'; c._superseded = true; }
        if (i > passIdx) c._dup = true;
      });
    });

    list.forEach((c) => {
      if (c._dup) c._level = 'dup';
      else if (c.status === 'graded') c._level = isPass(c._grade) ? 'earned' : (c._grade ? 'failed' : 'enrolled');
      else if (c.status === 'enrolled') c._level = 'enrolled';
      else c._level = 'planned';
    });
    return list;
  }

  /**
   * 指定した段階（修得済みのみ／履修中まで／予定まで）の単位を数える。
   * 単位互換（放送大学4・高知大8・県立大8）と他学群専門科目（16）の上限を適用する。
   */
  function countCredits(list, levels) {
    const sel = list
      .filter((c) => levels.indexOf(c._level) >= 0 && countable(c))
      .sort((a, b) => (LEVEL_RANK[a._level] - LEVEL_RANK[b._level]) || byOrder(a, b));
    const usedSrc = {};
    let usedOther = 0;
    const byCat = {};
    const bySub = {};
    Object.keys(CATEGORIES).forEach((k) => { byCat[k] = 0; });
    let total = 0;
    let cut = 0;
    const cutDetail = { houso: 0, kochi_u: 0, kochi_pref: 0, tagakugun: 0 };

    sel.forEach((c) => {
      const cr = c.credits;
      let counted = cr;
      const srcCap = RULES.transferCaps[c.source];
      if (srcCap != null) {
        const room = Math.max(0, srcCap - (usedSrc[c.source] || 0));
        if (counted > room) { cutDetail[c.source] += counted - room; counted = room; }
      }
      if (c.cat === 'tagakugun') {
        const room = Math.max(0, RULES.graduation.otherFacultyCap - usedOther);
        if (counted > room) { cutDetail.tagakugun += counted - room; counted = room; }
        usedOther += counted;
      }
      if (srcCap != null) usedSrc[c.source] = (usedSrc[c.source] || 0) + counted;
      cut += cr - counted;
      const cat = CATEGORIES[c.cat] ? c.cat : 'other';
      byCat[cat] += counted;
      const sk = cat + '.' + (c.sub || '');
      bySub[sk] = (bySub[sk] || 0) + counted;
      total += counted;
    });
    return { byCat, bySub, total, cut, cutDetail };
  }

  function statusOf(min, e, en, p) {
    if (e >= min) return 'done';
    if (en >= min) return 'enrolled';
    if (p >= min) return 'planned';
    return 'short';
  }

  /** 卒業要件（124単位以上 + 科目区分ごとの必要単位） */
  function graduation(list) {
    const t = {
      earned: countCredits(list, LV.earned),
      enrolled: countCredits(list, LV.enrolled),
      planned: countCredits(list, LV.planned)
    };
    const rows = REQUIRED_CATS.map((key) => {
      const min = CATEGORIES[key].min;
      const e = t.earned.byCat[key], en = t.enrolled.byCat[key], p = t.planned.byCat[key];
      return { key, label: CATEGORIES[key].label, short: CATEGORIES[key].short, min, earned: e, enrolled: en, planned: p, status: statusOf(min, e, en, p) };
    });
    const min = RULES.graduation.total;
    const total = {
      key: 'total', label: '卒業に必要な総単位数', short: '合計', min,
      earned: t.earned.total, enrolled: t.enrolled.total, planned: t.planned.total,
      status: statusOf(min, t.earned.total, t.enrolled.total, t.planned.total)
    };
    const ok = {};
    ['earned', 'enrolled', 'planned'].forEach((lv) => {
      ok[lv] = total[lv] >= min && rows.every((r) => r[lv] >= r.min);
    });
    return { rows, total, ok, tally: t };
  }

  function majorGroupOf(cat) {
    if (cat.cat === 'kougaku' || cat.sub === 'kiso') return 'group1';
    if (cat.sub === 'hatten') return 'hatten';
    if (cat.sub === 'ryouiki') return 'ryouiki';
    return null;
  }

  function majorCredits(list, majorKey, levels) {
    const g = { group1: 0, hatten: 0, ryouiki: 0 };
    list.forEach((c) => {
      if (levels.indexOf(c._level) < 0 || !countable(c) || !c._cat || !c._cat.marks[majorKey]) return;
      const grp = majorGroupOf(c._cat);
      if (grp) g[grp] += c.credits;
    });
    return g;
  }

  /** 授業科目表の1科目について、履修データ上の状態を返す */
  function courseState(list, catalogId) {
    const recs = list.filter((r) => r.catalogId === catalogId && r._level !== 'dup');
    if (recs.some((r) => r._level === 'earned')) return 'earned';
    if (recs.some((r) => r._level === 'enrolled')) return 'enrolled';
    if (recs.some((r) => r._level === 'failed')) return 'failed';
    if (recs.some((r) => r._level === 'planned')) return 'planned';
    return 'none';
  }

  /**
   * 専攻修了要件
   *   ①工学系共通・専門基礎 16以上 / ②専門発展 10以上 / ③専攻領域 16以上（○印の科目のみ算入）
   *   ※印: 履修登録必須 / ★印: 修得必須（通常は卒業研究、3年次半卒業は学士特別研究）
   */
  function majorProgress(list, majorKey, gradMode) {
    const req = RULES.majorRequirement;
    const c = {
      earned: majorCredits(list, majorKey, LV.earned),
      enrolled: majorCredits(list, majorKey, LV.enrolled),
      planned: majorCredits(list, majorKey, LV.planned)
    };
    const groups = [
      { key: 'group1', label: '①工学系共通・専門基礎科目', min: req.group1 },
      { key: 'hatten', label: '②専門発展科目', min: req.hatten },
      { key: 'ryouiki', label: '③専攻領域科目', min: req.ryouiki }
    ].map((g) => Object.assign(g, {
      earned: c.earned[g.key], enrolled: c.enrolled[g.key], planned: c.planned[g.key],
      status: statusOf(g.min, c.earned[g.key], c.enrolled[g.key], c.planned[g.key])
    }));

    // ※ 履修登録必須: 登録済み（成績がFでも登録はしている）なら満たす
    const regReq = COURSES.filter((cc) => cc.marks[majorKey] === 'r').map((cc) => {
      const st = courseState(list, cc.id);
      const lvl = (st === 'earned' || st === 'failed') ? 'earned' : st === 'enrolled' ? 'enrolled' : st === 'planned' ? 'planned' : 'none';
      return { course: cc, state: st, level: lvl };
    });

    const starSpecial = gradMode === '3.5' ? 'bachelorSpecial' : 'thesis';
    const stars = COURSES.filter((cc) => cc.marks[majorKey] === 's' && cc.special === starSpecial).map((cc) => {
      const st = courseState(list, cc.id);
      return { course: cc, state: st, level: st === 'failed' ? 'none' : st };
    });

    const ok = {};
    ['earned', 'enrolled', 'planned'].forEach((lv) => {
      const allowed = LV[lv];
      ok[lv] = groups.every((g) => g[lv] >= g.min) &&
        regReq.every((r) => allowed.indexOf(r.level) >= 0) &&
        stars.every((s) => allowed.indexOf(s.level) >= 0);
    });

    return { major: majorKey, label: MAJORS[majorKey].label, groups, regReq, stars, ok };
  }

  /**
   * 副専攻（データ＆イノベーション学群）: 専攻修了を前提に、副専攻とする専攻の①②の最低修得単位数を満たすこと。
   * ※ 専攻と副専攻で同じ科目を二重に数えてよいかは便覧に明記がないため、ここでは区別せずに数える。
   */
  function subMajorProgress(list, majorKey, subKey, gradMode) {
    if (!subKey || subKey === majorKey || !MAJORS[subKey]) return null;
    const main = majorProgress(list, majorKey, gradMode);
    const sub = majorProgress(list, subKey, gradMode);
    const groups = sub.groups.filter((g) => g.key !== 'ryouiki');
    const ok = {};
    ['earned', 'enrolled', 'planned'].forEach((lv) => {
      ok[lv] = main.ok[lv] && groups.every((g) => g[lv] >= g.min);
    });
    return { major: subKey, label: MAJORS[subKey].label, groups, mainOk: main.ok, ok };
  }

  /**
   * GPA / GPT
   *   GPA = Σ(単位数 × GP) ÷ Σ(履修単位数)  … AA〜F の科目が対象（T・I・W は対象外）
   *   GPT = Σ(単位数 × GP)                  … GPAの分子（グレードポイントの合計）
   *   対象は本学が提供する卒業要件に係る科目（卒業要件外・放送大学・単位互換・認定科目は除く）
   *   opts.projected=true のとき、履修中・履修予定の科目は「予想成績」があればそれで計算する
   */
  /** GPAの対象になりうる科目か（本学提供・卒業要件内・重複でない・GPA対象外の指定なし） */
  function gpaEligible(c) {
    return countable(c) && !c.gpaExclude && c.source === 'kut' && c._level !== 'dup';
  }

  /** 予想GPAに使われる予想成績（履修中・履修予定でGPA対象の科目に入っている予想成績）の件数と単位数 */
  function expectedInList(list, filterFn) {
    let count = 0;
    let credits = 0;
    list.forEach((c) => {
      if (filterFn && !filterFn(c)) return;
      if (!gpaEligible(c) || (c._level !== 'enrolled' && c._level !== 'planned')) return;
      const g = c.expectedGrade;
      if (!g || !GRADES[g] || GRADES[g].gp === null) return;
      count++;
      credits += c.credits;
    });
    return { count, credits };
  }

  function gpaInList(list, filterFn, opts) {
    const projected = !!(opts && opts.projected);
    let pts = 0;
    let cr = 0;
    list.forEach((c) => {
      if (filterFn && !filterFn(c)) return;
      if (!gpaEligible(c)) return;
      let g = null;
      if (c._level === 'earned' || c._level === 'failed') g = c._effGrade;
      else if (projected && (c._level === 'enrolled' || c._level === 'planned')) g = c.expectedGrade || null;
      if (!g || !GRADES[g] || GRADES[g].gp === null) return;
      pts += GRADES[g].gp * c.credits;
      cr += c.credits;
    });
    return { gpa: cr > 0 ? pts / cr : null, gpt: pts, credits: cr };
  }

  function gpaReport(list) {
    const maxYear = Math.max(4, ...list.map((c) => c.year));
    const years = [];
    let lastGraded = 0;
    for (let y = 1; y <= maxYear; y++) if (gpaInList(list, (c) => c.year === y).credits > 0) lastGraded = y;
    for (let y = 1; y <= maxYear; y++) {
      const single = gpaInList(list, (c) => c.year === y);
      const cum = gpaInList(list, (c) => c.year <= y);
      const earned = countCredits(list.filter((c) => c.year === y), LV.earned).total;
      // 通算GPAは成績のある最後の学年まで（それ以降は未来なので表示しない）
      const showCum = y <= lastGraded;
      // 予想GPA: その学年に予想成績があるときだけ（予想成績を含めて計算）
      const exp = expectedInList(list, (c) => c.year === y);
      const proj = exp.count > 0 ? gpaInList(list, (c) => c.year === y, { projected: true }) : null;
      years.push({
        year: y, gpa: single.gpa, gpt: single.gpt, credits: single.credits,
        cumGpa: showCum ? cum.gpa : null, cumGpt: showCum ? cum.gpt : null, earned,
        expected: exp, projGpa: proj ? proj.gpa : null, projGpt: proj ? proj.gpt : null
      });
    }
    const terms = [];
    for (let y = 1; y <= maxYear; y++) {
      TERM_LIST.forEach((t) => {
        const r = gpaInList(list, (c) => c.year === y && c.term === t);
        if (r.credits > 0) terms.push({ year: y, term: t, gpa: r.gpa, gpt: r.gpt, credits: r.credits });
      });
    }
    return {
      overall: gpaInList(list),
      projected: gpaInList(list, null, { projected: true }),
      expected: expectedInList(list),
      years,
      terms
    };
  }

  /** 目標GPAに必要な、今後の科目の平均GP */
  function requiredAverageGp(current, remainingCredits, targetGpa) {
    const R = num(remainingCredits);
    if (R <= 0) return null;
    return (num(targetGpa) * (current.credits + R) - current.gpt) / R;
  }

  /** 年度（学年）ごとの履修登録単位（年間履修上限48単位。卒業要件外・認定科目は含まない） */
  function annualLoad(list) {
    const maxYear = Math.max(4, ...list.map((c) => c.year));
    const out = [];
    for (let y = 1; y <= maxYear; y++) {
      let registered = 0;
      let planned = 0;
      list.forEach((c) => {
        if (c.year !== y || c.outside || c.cat === 'gaigai' || c.source === 'nintei') return;
        if (c.status === 'planned') planned += c.credits; else registered += c.credits;
      });
      out.push({ year: y, registered, planned, total: registered + planned, cap: RULES.annualCap, over: registered + planned > RULES.annualCap });
    }
    return out;
  }

  /** 科目を追加するときの状態の初期値: 今より前の学年は履修済み、今の学年は履修中、先の学年は履修予定 */
  function defaultStatusForYear(year, currentGradeNum) {
    const y = num(year), cg = num(currentGradeNum) || 1;
    return y < cg ? 'graded' : y === cg ? 'enrolled' : 'planned';
  }

  /** 設定の卒業予定が早期卒業（3年次卒業・3年次半卒業）か */
  function isEarlyMode(gradMode) { return gradMode === '3' || gradMode === '3.5'; }
  /** 早期卒業の設定でないときに候補から外す科目か（学士特別研究は3年次半卒業限定） */
  function hiddenForMode(cc, gradMode) { return cc.special === 'bachelorSpecial' && gradMode !== '3.5'; }

  /** 早期卒業（3年次卒業・3年次半卒業）の判定 */
  function earlyGraduation(list, settings) {
    const upTo3 = list.filter((c) => c.year <= 3);
    const grad3 = graduation(upTo3);
    const gpa3 = gpaInList(list, (c) => c.year <= 3);
    const gpa3p = gpaInList(list, (c) => c.year <= 3, { projected: true });
    const bsState = courseState(list, '学士特別研究');
    return {
      three: {
        creditsOk: grad3.ok,
        credits: { earned: grad3.total.earned, enrolled: grad3.total.enrolled, planned: grad3.total.planned },
        gpa: gpa3.gpa,
        gpaProjected: gpa3p.gpa,
        gpaOk: gpa3.gpa !== null && gpa3.gpa >= RULES.early3.gpa,
        gradSchool: !!(settings && settings.gradSchool)
      },
      threeHalf: {
        credits: { earned: grad3.total.earned, enrolled: grad3.total.enrolled, planned: grad3.total.planned },
        creditsOk: {
          earned: grad3.total.earned >= RULES.early35.credits,
          enrolled: grad3.total.enrolled >= RULES.early35.credits,
          planned: grad3.total.planned >= RULES.early35.credits
        },
        bachelorSpecial: bsState
      }
    };
  }

  /** 専攻の設定で「専攻修了を目指さない」を選んでいるか（専攻に関わるチェックとアドバイスを出さない） */
  const NO_MAJOR = 'none';
  function skipsMajor(settings) {
    return !!settings && settings.major === NO_MAJOR;
  }

  /** 専攻配属の条件（2年次終了時の修得単位が60単位以上なら3年次第1クォータに配属） */
  function majorSelection(list) {
    const upTo2 = list.filter((c) => c.year <= 2);
    return {
      min: RULES.majorSelectionMinCredits,
      earned: countCredits(upTo2, LV.earned).total,
      enrolled: countCredits(upTo2, LV.enrolled).total,
      planned: countCredits(upTo2, LV.planned).total
    };
  }

  /** 専攻の履修候補（まだ修得・登録・予定していない ○印の科目） */
  function majorCandidates(list, majorKey, gradMode) {
    const order = { group1: 0, hatten: 1, ryouiki: 2 };
    return COURSES
      .filter((cc) => cc.marks[majorKey] && !cc.outside && !hiddenForMode(cc, gradMode))
      .map((cc) => ({ course: cc, mark: cc.marks[majorKey], group: majorGroupOf(cc), state: courseState(list, cc.id) }))
      .filter((x) => x.state === 'none' || x.state === 'failed')
      .sort((a, b) => (order[a.group] - order[b.group]) || (a.course.years[0] - b.course.years[0]));
  }

  /** 区分の履修候補（授業科目表のうち、まだ履修していない科目） */
  function categoryCandidates(list, catKey, fromYear, gradMode) {
    return COURSES.filter((cc) => cc.cat === catKey && !cc.outside && !/留学生/.test(cc.note) && !hiddenForMode(cc, gradMode) &&
      courseState(list, cc.id) === 'none' && Math.max.apply(null, cc.years) >= (fromYear || 1));
  }

  /** 「今後必要なこと」の一覧を作る */
  function advice(list, settings, results, today) {
    const out = [];
    const cg = currentGrade(settings, today);
    const push = (level, title, detail) => out.push({ level, title, detail: detail || '' });
    const names = (arr, n) => arr.slice(0, n).map((x) => x.name + '（' + '配当' + x.years.join('・') + '年次・' + x.credits + '単位）').join('、') + (arr.length > n ? ' など' : '');

    // 入力漏れ
    const noGrade = list.filter((c) => c.status === 'graded' && !c._grade);
    if (noGrade.length) push('warn', '成績が未入力の科目があります', noGrade.map((c) => c.name).join('、') + ' — 「履修済み」にした科目は成績を選んでください。');
    // 今の学年より先の学年に、履修済み・履修中の科目がある（学年の入力違いの可能性）
    const futureDone = list.filter((c) => (c.status === 'graded' || c.status === 'enrolled') && c.year > cg);
    if (futureDone.length) push('warn', '今の学年（' + cg + '年次）より先の学年に、履修済み・履修中の科目があります',
      futureDone.slice(0, 12).map((c) => c.year + '年次 ' + c.name).join('、') + (futureDone.length > 12 ? ' など ' + futureDone.length + ' 科目' : '') +
      ' — 学年が正しいか確認してください（' + RULES.admissionLabel + 'として、今は' + cg + '年次で計算しています。「設定・データ」で今の学年を指定することもできます）。');
    const stalePlan = list.filter((c) => c.status === 'planned' && c.year < cg);
    if (stalePlan.length) push('warn', '過去の学年の科目が「履修予定」のままです', stalePlan.map((c) => c.year + '年次 ' + c.name).join('、') + ' — 実際に履修したなら成績を、履修しなかったなら削除してください。');
    const dups = list.filter((c) => c._dup);
    if (dups.length) push('warn', '修得済みの科目が重複して登録されています', dups.map((c) => c.name).join('、') + ' — 重複分は単位に数えていません（既に修得した科目は履修登録できません）。');
    const legacy = list.filter((c) => C.LEGACY_TERMS[c.term]);
    if (legacy.length) push('warn', '「集中」のままの科目があります。夏季集中か冬季集中かを選び直してください', legacy.map((c) => c.year + '年次 ' + c.name).join('、'));

    // 集中講義: 日程が一部でも重なる場合は複数科目を履修できない（学生便覧「履修」）
    const intensive = {};
    list.forEach((c) => {
      if (C.INTENSIVE_TERMS.indexOf(c.term) < 0 || c._level === 'dup' || c._level === 'failed' || c._level === 'earned') return;
      const k = c.year + '年次 ' + c.term;
      (intensive[k] = intensive[k] || []).push(c.name);
    });
    Object.keys(intensive).forEach((k) => {
      if (intensive[k].length >= 2) push('info', k + 'に ' + intensive[k].length + ' 科目を予定しています。日程が重ならないか確認してください', intensive[k].join('、') + ' — 集中講義は日程が一部でも重なると複数科目を履修できません。日程はポータルで連絡されます。');
    });

    // 卒業要件
    const g = results.graduation;
    g.rows.concat([g.total]).forEach((r) => {
      const label = r.key === 'total' ? '卒業に必要な総単位（' + r.min + '単位）' : r.label + '（' + r.min + '単位以上）';
      if (r.status === 'short') {
        const lack = r.min - r.planned;
        let detail = '修得済み ' + r.earned + ' / 履修中を含め ' + r.enrolled + ' / 履修予定を含め ' + r.planned + ' 単位。';
        if (r.key !== 'total') {
          const cand = categoryCandidates(list, r.key, cg, settings && settings.gradMode);
          if (cand.length) detail += ' 候補: ' + names(cand, 6);
        } else {
          detail += ' 区分の最低単位を満たした上で、どの区分（他学群専門科目は16単位まで）でも算入できます。';
        }
        push('danger', label + 'が、履修予定を含めてもあと ' + lack + ' 単位足りません', detail);
      } else if (r.status === 'planned') {
        push('info', label + 'は、予定の科目をすべて修得すれば満たせます', '修得済み ' + r.earned + ' 単位、履修中・履修予定の科目で残り ' + (r.min - r.earned) + ' 単位を確保する計画です。');
      } else if (r.status === 'enrolled') {
        push('ok', label + 'は、履修中の科目を修得すれば満たせます', '修得済み ' + r.earned + ' 単位 / 必要 ' + r.min + ' 単位');
      }
    });
    const cutD = g.tally.planned.cutDetail;
    if (cutD.tagakugun > 0) push('warn', '他学群専門科目が上限（16単位）を超えています', cutD.tagakugun + ' 単位は卒業要件に算入されません。');
    ['houso', 'kochi_u', 'kochi_pref'].forEach((s) => {
      if (cutD[s] > 0) push('warn', C.SOURCES[s] + 'の単位が卒業要件に算入できる上限（' + RULES.transferCaps[s] + '単位）を超えています', cutD[s] + ' 単位は卒業要件に算入されません。');
    });
    const houso = list.filter((c) => c.source === 'houso' && c._level !== 'dup');
    if (houso.length > RULES.housoMaxCourses) push('danger', '放送大学科目は卒業までに2科目までしか履修できません', '現在 ' + houso.length + ' 科目（' + houso.map((c) => c.name).join('、') + '）。単位修得の有無にかかわらず2科目までです。');

    // 年間履修上限
    results.annual.forEach((a) => {
      if (a.over) push('danger', a.year + '年次・' + fiscalYearLabel(a.year) + ' の履修単位が年間履修上限48単位を超えています', '登録済み ' + a.registered + ' + 履修予定 ' + a.planned + ' = ' + a.total + ' 単位。卒業要件外科目・教職・学芸員科目は上限に含まれません。');
    });

    // 専攻配属
    const ms = results.majorSelection;
    if (cg <= 2 && !skipsMajor(settings)) {
      if (ms.planned < ms.min) push('warn', '2年次終了時の単位が、履修予定を含めても' + ms.min + '単位に届かず、専攻への配属が遅れる見込みです', '2年次までの単位: 修得済み ' + ms.earned + ' / 履修予定を含め ' + ms.planned + ' 単位。' + ms.min + '単位以上なら3年次第1クォータに配属されます。届かない場合は、' + ms.min + '単位以上になったクォータの末に配属できます。');
      else if (ms.enrolled < ms.min) push('info', '専攻配属の条件（2年次終了時に' + ms.min + '単位以上）は、履修予定の科目まで修得すれば満たせます', '2年次までの単位: 修得済み ' + ms.earned + ' / 履修中を含め ' + ms.enrolled + ' / 履修予定を含め ' + ms.planned + ' 単位');
    }

    // 専攻修了
    const mp = results.major;
    if (mp) {
      const mlabel = mp.label;
      mp.stars.forEach((s) => {
        if (s.level === 'none') push(cg >= 4 ? 'danger' : 'warn', mlabel + ': ★修得必須の「' + s.course.name + '」（' + '配当' + s.course.years.join('・') + '年次・' + s.course.credits + '単位）がまだ計画に入っていません', s.course.special === 'thesis' ? '卒業研究は専攻修了要件の修得必須科目です。' : '3年次半卒業では学士特別研究が専攻修了要件の修得必須科目です。');
      });
      const missingReg = mp.regReq.filter((r) => r.level === 'none');
      const past = missingReg.filter((r) => Math.max.apply(null, r.course.years) < cg);
      const future = missingReg.filter((r) => Math.max.apply(null, r.course.years) >= cg);
      if (past.length) push('danger', mlabel + ': 配当年次を過ぎた※履修登録必須科目が未登録です', names(past.map((r) => r.course), 20) + ' — 専攻修了には履修登録が必要です。教務課・指導教員に相談してください。');
      if (future.length) push('warn', mlabel + ': ※履修登録必須科目のうち、まだ計画にない科目があります', names(future.map((r) => r.course), 20));
      mp.groups.forEach((gr) => {
        if (gr.status === 'short') {
          const cand = majorCandidates(list, mp.major, settings && settings.gradMode).filter((x) => x.group === gr.key).map((x) => x.course);
          push('danger', mlabel + ': ' + gr.label + 'が、履修予定を含めてもあと ' + (gr.min - gr.planned) + ' 単位足りません（必要 ' + gr.min + '単位、○印の科目のみ算入）', cand.length ? '候補: ' + names(cand, 8) : '');
        } else if (gr.status === 'planned') {
          push('info', mlabel + ': ' + gr.label + 'は、予定の科目をすべて修得すれば満たせます', '修得済み ' + gr.earned + ' / 必要 ' + gr.min + ' 単位');
        }
      });
      if (mp.ok.earned) push('ok', mlabel + 'の修了要件をすべて満たしています', '');
    } else if (!skipsMajor(settings)) {
      push('info', '専攻が未設定です', '「設定・データ」で専攻を選ぶと、専攻修了要件のチェックと履修候補が表示されます。専攻修了を目指さない場合は「専攻修了を目指さない」を選んでください。');
    }

    // 不合格の科目
    const failed = list.filter((c) => c._level === 'failed' && c._grade === 'F' && !c._superseded);
    const retaken = failed.filter((f) => list.some((x) => x !== f && courseKey(x) === courseKey(f) && orderKey(x) > orderKey(f) && x._level !== 'failed'));
    const notRetaken = failed.filter((f) => retaken.indexOf(f) < 0);
    if (notRetaken.length) push('info', '不合格（F）の科目があります', notRetaken.map((c) => c.name).join('、') + ' — 再履修して合格すると、従前のF評価はW（GPA対象外）になります。');

    // 早期卒業
    const mode = settings && settings.gradMode;
    const eg = results.early;
    if (mode === '3') {
      const t = eg.three;
      if (!t.gradSchool) push('warn', '3年次卒業は本学大学院への進学が条件です', '「設定」で大学院進学予定にチェックを入れてください。');
      if (!t.creditsOk.planned) push('danger', '3年次卒業: 3年次までの科目で卒業要件を満たす計画になっていません', '3年次までの単位: 履修予定を含め ' + t.credits.planned + ' 単位。各区分の最低単位と124単位を3年次終了までに修得する必要があります。');
      if (t.gpa !== null && t.gpa < RULES.early3.gpa) push('warn', '3年次卒業: 3年次終了時のGPAが2.8以上必要です', '現在の3年次までのGPA: ' + t.gpa.toFixed(2));
    }
    if (mode === '3.5') {
      const h = eg.threeHalf;
      if (!h.creditsOk.planned) push('danger', '3年次半卒業: 3年次終了までに120単位以上が必要です', '3年次までの単位: 履修予定を含め ' + h.credits.planned + ' 単位');
      if (h.bachelorSpecial === 'none' || h.bachelorSpecial === 'failed') push('warn', '3年次半卒業: 学士特別研究（4単位）の合格が必要です', '学士特別研究を必ず履修登録してください。');
    }

    if (!list.length) push('info', 'まだ科目が登録されていません', '「科目を追加」タブから、修得済みの科目やこれから取りたい科目を追加してください。');

    const rank = { danger: 0, warn: 1, info: 2, ok: 3 };
    return out.sort((a, b) => rank[a.level] - rank[b.level]);
  }

  /** すべての計算をまとめて行う */
  function computeAll(state, today) {
    const settings = (state && state.settings) || {};
    const list = prepare((state && state.courses) || []);
    const results = {
      list,
      currentGrade: currentGrade(settings, today),
      graduation: graduation(list),
      major: MAJORS[settings.major] ? majorProgress(list, settings.major, settings.gradMode) : null,
      subMajor: MAJORS[settings.major] ? subMajorProgress(list, settings.major, settings.subMajor, settings.gradMode) : null,
      gpa: gpaReport(list),
      annual: annualLoad(list),
      majorSelection: majorSelection(list),
      early: earlyGraduation(list, settings)
    };
    results.advice = advice(list, settings, results, today);
    return results;
  }

  const API = {
    countable, gpaEligible, expectedInList, currentGrade, fiscalYearLabel, prepare, countCredits, graduation,
    majorProgress, subMajorProgress, gpaInList, gpaReport, requiredAverageGp,
    annualLoad, earlyGraduation, isEarlyMode, hiddenForMode, defaultStatusForYear, NO_MAJOR, skipsMajor, majorSelection, majorCandidates, categoryCandidates,
    courseState, advice, computeAll, orderKey, TERM_LIST
  };
  root.KUT_LOGIC = API;
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
})(typeof globalThis !== 'undefined' ? globalThis : this);
