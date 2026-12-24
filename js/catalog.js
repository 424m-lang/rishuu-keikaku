/*
 * 令和7年度入学 データ＆イノベーション学群 の授業科目・卒業要件・専攻修了要件データ
 *
 * 出典（高知工科大学 学生便覧 令和5～8年度 / 2026年12月時点で確認）
 *   - 学生便覧トップ:
 *     https://sites.google.com/kochi-tech.ac.jp/kut-studenthandbook/学生便覧令和年度
 *   - 卒業（令和6～8年度入学生）: 卒業要件の科目区分別単位数、他学群専門科目16単位、早期卒業、
 *     工学系共通科目の配当年次（P21、令和6～8年度入学生共通）
 *   - R7専攻・副専攻制度: 卒業研究・学士特別研究、副専攻要件。
 *   - 専攻及び副専攻に関する取扱要領（令和8年4月1日改正、令和7年度入学生から適用）:
 *     https://www.kppuc.ac.jp/regulations/rule/614.html
 *     専攻配属の条件（2年次終了時60単位以上で3年次第1クォータに配属。満たさない場合は、60単位以上に
 *     なったクォータの末に配属が可能）、修了証明書、卒業見込証明書への修了見込の記載。
 *     便覧のR7ページには「60単位未満の場合は専攻を選択できない」とだけあるが、改正後の要領に合わせた
 *     令和7年度入学生は、D&I学群の「専攻の仮配属」はない（R6では対象だった）。専攻配属時期の図はR6と同じ
 *   - 履修: 年間履修上限48単位、単位互換の上限（高知大・県立大 各8、放送大学 4）、放送大学は卒業まで2科目
 *   - 授業: 成績評価（AA/A/B/C/F/T/I/W）と GPA の計算式
 *   - 令和7年度 授業科目表・専攻修了要件表（冊子 P26～27, P35～36）
 *       令和6年度からの主な違い: 地域社会と法文化・現代生活論（3年）の追加、応用化学概論 2年→1年、
 *       日本語（留学生のみ）3→2単位、教職数学演習1・2 → 教職数学演習、
 *       English Today・Exploring Rural Communities in Japan・現代化学の基礎・ヒトの生物学は表に無い
 *       （専攻名・スタディスキルズの対象・共生のための技術者倫理の扱いは、令和6年度の正誤表の内容が反映済み）
 *   - 令和7年度 学生便覧の修正について（2025/8/20 正誤表）: D&I学群に関係する修正はなし
 *   - 放送大学科目の開講時期: 令和8年度 授業時間割サイト「放送大学科目の履修について」の講義日程「2学期」
 *       （科目ごとの記載は無く、全体で2学期。登録は1クォータの履修登録期間のみ）
 *   - 利用者からの連絡による変更（冊子にはまだ反映されていない内容）
 *       ・IoT概論: 専門基礎科目 → 工学系共通科目（配当年次2年・2単位・○※は冊子P35のまま。R7冊子でも専門基礎科目）
 *
 * 専攻欄の記号:  o = ○ 専攻修了要件科目
 *               r = ○※ 専攻修了要件科目 かつ 履修登録必須科目
 *               s = ○★ 専攻修了要件科目 かつ 修得必須科目
 */
(function (root) {
  'use strict';

  var RULES = {
    admissionYear: 2025, // 令和7年度
    admissionLabel: '令和7年度入学',
    faculty: 'データ＆イノベーション学群',
    degree: '学士（データ＆イノベーション学）',
    graduation: {
      total: 124,
      minYears: 4,
      otherFacultyCap: 16 // 他学群専門科目は16単位まで卒業要件に算入（専門60単位には含まない）
    },
    annualCap: 48, // 年間履修上限（卒業要件外・教職・学芸員科目は含まない）
    transferCaps: { houso: 4, kochi_u: 8, kochi_pref: 8 }, // 単位互換で卒業要件に算入できる上限
    housoMaxCourses: 2, // 放送大学科目は単位修得の有無にかかわらず卒業までに2科目まで
    majorSelectionMinCredits: 60, // 2年次終了時に60単位以上で3年次第1クォータに専攻配属（未満なら60単位以上になったクォータの末に配属可能）
    majorRequirement: { group1: 16, hatten: 10, ryouiki: 16 },
    early3: { gpa: 2.8 }, // 3年次卒業: 3年次終了時GPA2.8以上・卒業要件単位修得・本学大学院進学
    early35: { credits: 120 } // 3年次半卒業: 3年次終了時120単位以上・学士特別研究合格
  };

  // 卒業要件の科目区分（令和6～8年度入学生の卒業要件表: D&I学群 人文社会10 / 自然科学12 / 工学系共通12 / 専門60）
  var CATEGORIES = {
    jinbun: {
      label: '人文・社会科学等科目', short: '人文社会', min: 10,
      subs: { kyouyou: '教養科目', eigo: '基礎科目（英語）', jinzai: '基礎科目（人材育成）' }
    },
    shizen: {
      label: '自然科学等科目', short: '自然科学', min: 12,
      subs: { kyouyou: '教養科目', suugaku: '基礎科目（数学）', jouhou: '基礎科目（情報処理）' }
    },
    kougaku: {
      label: '工学系共通科目', short: '工学系共通', min: 12,
      subs: { kougaku: '工学系共通科目' }
    },
    senmon: {
      label: '専門科目（専門基礎・専門発展・専攻領域）', short: '専門', min: 60,
      subs: { kiso: '専門基礎科目', hatten: '専門発展科目', ryouiki: '専攻領域科目' }
    },
    tagakugun: {
      label: '他学群専門科目', short: '他学群', min: 0,
      subs: { tagakugun: '他学群専門科目' }
    },
    other: {
      label: 'その他（区分なし）', short: 'その他', min: 0,
      subs: { other: 'その他' }
    }
  };
  var REQUIRED_CATS = ['jinbun', 'shizen', 'kougaku', 'senmon'];

  var MAJORS = {
    ai: { label: 'AI・データサイエンス専攻', short: 'AI・DS' },
    di: { label: 'デジタルイノベーション専攻', short: 'DI' }
  };

  var SOURCES = {
    kut: '本学',
    houso: '放送大学',
    kochi_u: '高知大学（単位互換）',
    kochi_pref: '高知県立大学（単位互換）',
    nintei: '既修得単位の認定など'
  };

  // 成績評価（学生便覧「授業」P18）
  var GRADES = {
    AA: { gp: 4, pass: true, label: '特に優れた成績を示したもの' },
    A: { gp: 3, pass: true, label: '優れた成績を示したもの' },
    B: { gp: 2, pass: true, label: '良好と認められる成績を示したもの' },
    C: { gp: 1, pass: true, label: '合格と認められる成績を示したもの' },
    F: { gp: 0, pass: false, label: '不合格' },
    T: { gp: null, pass: true, label: '学則第54条～第56条に基づき修得したものとみなした科目' },
    I: { gp: null, pass: false, label: '成績の保留' },
    W: { gp: null, pass: false, label: '履修の取消（同一科目を再履修し合格した場合の従前科目の評価）' }
  };

  // 開講時期。集中講義は主に9月（夏期集中講義期間）と2月（冬期集中講義期間）に開講（学生便覧「履修」）
  // この順番が、選択肢・学年内の並べ替え・履修計画表の列・クォーター別GPAの並びになる（'その他' は「未定」と表示）
  var TERMS = ['1Q', '2Q', '1学期', '夏季集中', '3Q', '4Q', '2学期', '冬季集中', '通年', 'その他'];
  // 以前の版の名前 → 今の名前（読み込み時に自動で置き換える）
  var TERM_ALIASES = { '前期': '1学期', '後期': '2学期' };
  // 履修計画表で常に表示する列（1学期・2学期・通年・未定は、その学年のどこかで使われているときだけ列を出す）
  var ALWAYS_SHOWN_TERMS = ['1Q', '2Q', '夏季集中', '3Q', '4Q', '冬季集中'];
  var INTENSIVE_TERMS = ['夏季集中', '冬季集中'];
  // 以前の版で使っていた時期（読み込み時にそのまま残し、選び直してもらう）
  var LEGACY_TERMS = { '集中': '集中（夏季・冬季 未選択）' };

  // [科目名, 区分, 小区分, 配当年次, 単位数, オプション]
  var RAW = [
    // ===== 人文・社会科学等科目（P26） =====
    ['日本国憲法', 'jinbun', 'kyouyou', [1], 2],
    ['文化としての戦略と戦術', 'jinbun', 'kyouyou', [1], 2],
    ['日本人の教養', 'jinbun', 'kyouyou', [1], 2],
    ['人権問題と法律', 'jinbun', 'kyouyou', [1], 1],
    ['基礎心理学', 'jinbun', 'kyouyou', [1], 2],
    ['体育理論', 'jinbun', 'kyouyou', [1], 1],
    ['体育実技', 'jinbun', 'kyouyou', [1], 1],
    ['音楽文化論～人間・音楽・教育のかかわり～', 'jinbun', 'kyouyou', [1], 1],
    ['地域社会と法文化', 'jinbun', 'kyouyou', [3], 2],
    ['現代生活論', 'jinbun', 'kyouyou', [3], 2],
    ['危機管理概論', 'jinbun', 'kyouyou', [1], 2],
    ['心理学', 'jinbun', 'kyouyou', [2], 2],
    ['哲学', 'jinbun', 'kyouyou', [2], 2],
    ['倫理学', 'jinbun', 'kyouyou', [2], 2],
    ['日本史概説', 'jinbun', 'kyouyou', [2], 2],
    ['西洋史概説', 'jinbun', 'kyouyou', [2], 2],
    ['東洋史概説', 'jinbun', 'kyouyou', [2], 2],
    ['日本近現代史', 'jinbun', 'kyouyou', [2], 2],
    ['知的財産権と特許', 'jinbun', 'kyouyou', [3], 2],
    ['ドイツ語Ⅰ', 'jinbun', 'kyouyou', [3], 2, { source: 'houso' }],
    ['ドイツ語Ⅱ', 'jinbun', 'kyouyou', [3], 2, { source: 'houso' }],
    ['中国語Ⅰ', 'jinbun', 'kyouyou', [3], 2, { source: 'houso' }],
    ['中国語Ⅱ', 'jinbun', 'kyouyou', [3], 2, { source: 'houso' }],
    ['韓国語Ⅰ', 'jinbun', 'kyouyou', [3], 2, { source: 'houso' }],
    ['韓国語Ⅱ', 'jinbun', 'kyouyou', [3], 2, { source: 'houso' }],
    ['日本語', 'jinbun', 'kyouyou', [1, 2, 3, 4], 2, { note: '留学生のみ' }],
    ['English 1', 'jinbun', 'eigo', [1], 2],
    ['English 2', 'jinbun', 'eigo', [1], 2],
    ['Listening/Speaking', 'jinbun', 'eigo', [1], 1],
    ['Advanced English 1', 'jinbun', 'eigo', [1], 2],
    ['Reading Workshop', 'jinbun', 'eigo', [2], 2],
    ['English Communication', 'jinbun', 'eigo', [2], 2],
    ['Advanced English 2', 'jinbun', 'eigo', [2], 2],
    ['Advanced English 3', 'jinbun', 'eigo', [2, 3, 4], 2],
    ['Business English and TOEIC', 'jinbun', 'eigo', [2, 3, 4], 2],
    ['ビジネス英語基礎', 'jinbun', 'eigo', [2], 2, { note: 'データ＆イノベーション学群のみ' }],
    ['ビジネス英語', 'jinbun', 'eigo', [3], 2, { note: 'データ＆イノベーション学群のみ' }],
    ['キャリアセミナー', 'jinbun', 'jinzai', [3], 1, { outside: true }],

    // ===== 自然科学等科目（P27） =====
    ['物理学概論', 'shizen', 'kyouyou', [1], 2],
    ['高知の最先端農業～IoP（Internet of Plants）～', 'shizen', 'kyouyou', [1], 2],
    ['データ農業をやってみよう！IoPサマースクール', 'shizen', 'kyouyou', [2], 2],
    ['次世代農業を感じてみよう！IoPスプリングスクール', 'shizen', 'kyouyou', [1], 1],
    ['応用化学概論', 'shizen', 'kyouyou', [1], 2],
    ['地球システムの科学', 'shizen', 'kyouyou', [2], 2],
    ['リベラルアーツとしての科学', 'shizen', 'kyouyou', [2], 2],
    ['現代天文学・宇宙論への招待', 'shizen', 'kyouyou', [2], 2],
    ['数学基礎演習', 'shizen', 'suugaku', [1], 1, { outside: true, note: 'D&I学群は卒業要件外' }],
    ['基礎数学', 'shizen', 'suugaku', [1], 1],
    ['数学1', 'shizen', 'suugaku', [1], 2],
    ['数学2', 'shizen', 'suugaku', [1], 2],
    ['数学3', 'shizen', 'suugaku', [1], 2],
    ['数学4', 'shizen', 'suugaku', [1], 2],
    ['数学5', 'shizen', 'suugaku', [1], 2],
    ['数学7', 'shizen', 'suugaku', [1], 2],
    ['数学8', 'shizen', 'suugaku', [2], 2],
    ['数学9', 'shizen', 'suugaku', [2], 2],
    ['数学10', 'shizen', 'suugaku', [2], 2],
    ['線形代数学1', 'shizen', 'suugaku', [1], 2],
    ['線形代数学2', 'shizen', 'suugaku', [1], 2],
    ['微分積分学1', 'shizen', 'suugaku', [1], 2],
    ['微分積分学2', 'shizen', 'suugaku', [1], 2],
    ['微分積分学3', 'shizen', 'suugaku', [2], 2],
    ['微分方程式論', 'shizen', 'suugaku', [2], 2],
    ['代数学概論', 'shizen', 'suugaku', [2], 2],
    ['代数学1', 'shizen', 'suugaku', [3], 2],
    ['代数学2', 'shizen', 'suugaku', [4], 2],
    ['教職数学演習', 'shizen', 'suugaku', [3], 2, { outside: true }],
    ['データ工学のための数学基礎', 'shizen', 'suugaku', [1], 2, { note: 'データ＆イノベーション学群のみ' }],
    ['データ工学のための数学1', 'shizen', 'suugaku', [2], 2, { note: 'データ＆イノベーション学群のみ' }],
    ['データ工学のための数学2', 'shizen', 'suugaku', [3], 2, { note: 'データ＆イノベーション学群のみ' }],
    ['コンピュータリテラシー', 'shizen', 'jouhou', [1], 2],
    ['データサイエンスリテラシー', 'shizen', 'jouhou', [1], 2],
    ['情報科学基礎', 'shizen', 'jouhou', [1], 2],
    ['情報科学応用', 'shizen', 'jouhou', [1], 2],

    // ===== 工学系共通科目（配当年次は P21「工学系共通科目の配当年次」のD&I学群欄） =====
    ['材料力学', 'kougaku', 'kougaku', [1], 2],
    ['流れの科学', 'kougaku', 'kougaku', [4], 2],
    ['制御基礎', 'kougaku', 'kougaku', [4], 2],
    ['電気回路基礎', 'kougaku', 'kougaku', [2], 2],
    ['計測基礎', 'kougaku', 'kougaku', [2], 2],
    ['情報ネットワーク基礎', 'kougaku', 'kougaku', [1], 2],
    ['データサイエンスの基礎', 'kougaku', 'kougaku', [1], 2, { ai: 'r', di: 'r' }],
    ['基礎化学', 'kougaku', 'kougaku', [4], 2],
    ['生命科学', 'kougaku', 'kougaku', [4], 2],
    ['量子力学', 'kougaku', 'kougaku', [4], 2],
    ['経営学基礎', 'kougaku', 'kougaku', [1], 2],
    ['経済学基礎', 'kougaku', 'kougaku', [1], 2],
    ['工学概論', 'kougaku', 'kougaku', [4], 2],
    ['共生のための技術者倫理', 'kougaku', 'kougaku', [3], 2, { source: 'houso' }],
    // 冊子P35では専門基礎科目だが、工学系共通科目に変更された（利用者からの連絡）
    ['IoT概論', 'kougaku', 'kougaku', [2], 2, { ai: 'r', di: 'r' }],

    // ===== 専門基礎科目（P35） =====
    ['力学1', 'senmon', 'kiso', [1], 2],
    ['イノベーションの倫理', 'senmon', 'kiso', [1], 2, { ai: 'o', di: 'o' }],
    ['データ＆イノベーション概論', 'senmon', 'kiso', [1], 2, { ai: 'r', di: 'r' }],
    ['簿記・会計', 'senmon', 'kiso', [1], 2, { ai: 'r', di: 'r' }],
    ['先端デジタル価値創造', 'senmon', 'kiso', [1], 2, { ai: 'r', di: 'r' }],
    ['ICT概論', 'senmon', 'kiso', [1], 2, { ai: 'r', di: 'r' }],
    ['ITビジネス・マーケティング入門', 'senmon', 'kiso', [1], 2, { ai: 'o', di: 'o' }],
    ['社会資本マネジメント', 'senmon', 'kiso', [1], 2, { di: 'o' }],
    ['コンピュータシステム', 'senmon', 'kiso', [1], 2, { ai: 'r', di: 'r' }],
    ['インターネットシステム', 'senmon', 'kiso', [2], 2, { ai: 'o' }],
    ['経営管理論', 'senmon', 'kiso', [2], 2, { ai: 'o', di: 'o' }],
    ['社会心理学', 'senmon', 'kiso', [2], 2, { ai: 'o', di: 'o' }],
    ['マネジメント構造論', 'senmon', 'kiso', [2], 2, { ai: 'o', di: 'o' }],
    ['インターンシップ', 'senmon', 'kiso', [3], 2, { outside: true, note: '卒業要件に含まない' }],

    // ===== 専門発展科目（P35～36） =====
    ['力学2', 'senmon', 'hatten', [1], 2],
    ['統計モデル', 'senmon', 'hatten', [2], 2, { ai: 'o' }],
    ['人工知能と計算知能', 'senmon', 'hatten', [2], 2, { ai: 'o' }],
    ['財務・管理会計論', 'senmon', 'hatten', [2], 2, { di: 'o' }],
    ['未来社会基盤計画', 'senmon', 'hatten', [2], 2, { di: 'o' }],
    ['デジタルビジネス・トランスフォーメーション', 'senmon', 'hatten', [2], 2, { ai: 'o', di: 'o' }],
    ['DXのケーススタディ1', 'senmon', 'hatten', [2], 2, { ai: 'r', di: 'r' }],
    ['データサイエンスの実践', 'senmon', 'hatten', [2], 2, { ai: 'o' }],
    ['イノベーション創出', 'senmon', 'hatten', [2], 2, { ai: 'r', di: 'r' }],
    ['感性情報学概論', 'senmon', 'hatten', [2], 2, { di: 'o' }],
    ['地球システムデザイン', 'senmon', 'hatten', [2], 2, { ai: 'o' }],
    ['消費行動論', 'senmon', 'hatten', [2], 2, { di: 'o' }],
    ['データマイニング', 'senmon', 'hatten', [2], 2, { ai: 'o' }],
    ['DXのケーススタディ2', 'senmon', 'hatten', [2], 2, { ai: 'r', di: 'r' }],
    ['ネットワークシステムとセキュリティ', 'senmon', 'hatten', [3], 2, { ai: 'o' }],
    ['機械学習と深層学習', 'senmon', 'hatten', [3], 2, { ai: 'o' }],
    ['未来社会経営', 'senmon', 'hatten', [3], 2, { di: 'o' }],
    ['地域産業・起業論', 'senmon', 'hatten', [3], 2, { di: 'o' }],
    ['現象分析論', 'senmon', 'hatten', [3], 2, { di: 'o' }],
    ['空間情報学', 'senmon', 'hatten', [3], 2, { ai: 'o' }],
    ['企業価値評価論（E）', 'senmon', 'hatten', [3], 2, { di: 'r' }],
    ['AIマーケティング', 'senmon', 'hatten', [3], 2, { di: 'o' }],

    // ===== 専攻領域科目（P36） =====
    ['デジタルビジネスのフロンティア', 'senmon', 'ryouiki', [3], 2, { ai: 'o', di: 'o' }],
    ['地域DXの実践', 'senmon', 'ryouiki', [3], 2, { ai: 'r', di: 'r' }],
    ['アセット・マネジメント', 'senmon', 'ryouiki', [3], 2, { di: 'r' }],
    ['機械学習アドバンスト応用実習', 'senmon', 'ryouiki', [3], 2, { ai: 'r' }],
    ['環境リモートセンシング', 'senmon', 'ryouiki', [3], 2, { ai: 'r' }],
    ['AIロボティックス', 'senmon', 'ryouiki', [3], 2, { ai: 'o' }],
    ['AIヒューマンセンシング', 'senmon', 'ryouiki', [3], 2, { ai: 'r' }],
    ['行政経営論', 'senmon', 'ryouiki', [3], 2, { di: 'o' }],
    ['事業創造・起業特論', 'senmon', 'ryouiki', [3], 2, { di: 'o' }],
    ['経営と組織管理', 'senmon', 'ryouiki', [3], 2, { di: 'o' }],
    ['社会システムデザイン', 'senmon', 'ryouiki', [3], 2, { ai: 'o', di: 'o' }],
    ['金融論', 'senmon', 'ryouiki', [3], 2, { di: 'o' }],
    ['経営戦略論', 'senmon', 'ryouiki', [3], 2, { di: 'r' }],
    ['学士特別研究', 'senmon', 'ryouiki', [4], 4, { ai: 's', di: 's', special: 'bachelorSpecial', note: '3年次半卒業限定' }],
    ['卒業研究', 'senmon', 'ryouiki', [4], 8, { ai: 's', di: 's', special: 'thesis' }]
  ];

  var COURSES = RAW.map(function (r) {
    var o = r[5] || {};
    return {
      id: r[0],
      name: r[0],
      cat: r[1],
      sub: r[2],
      years: r[3],
      credits: r[4],
      source: o.source || 'kut',
      outside: !!o.outside,
      note: o.note || (o.source === 'houso' ? '放送大学科目' : ''),
      special: o.special || null,
      // 分かっている開講時期（科目を追加するときの時期の初期値）。
      // 放送大学科目は講義日程が「2学期」（令和8年度 授業時間割サイト「放送大学科目の履修について」）
      term: o.term || (o.source === 'houso' ? '2学期' : null),
      marks: { ai: o.ai || null, di: o.di || null }
    };
  });

  var BY_ID = {};
  COURSES.forEach(function (c) { BY_ID[c.id] = c; });

  var CATALOG = {
    RULES: RULES,
    CATEGORIES: CATEGORIES,
    REQUIRED_CATS: REQUIRED_CATS,
    MAJORS: MAJORS,
    SOURCES: SOURCES,
    GRADES: GRADES,
    TERMS: TERMS,
    ALWAYS_SHOWN_TERMS: ALWAYS_SHOWN_TERMS,
    TERM_ALIASES: TERM_ALIASES,
    INTENSIVE_TERMS: INTENSIVE_TERMS,
    LEGACY_TERMS: LEGACY_TERMS,
    COURSES: COURSES,
    byId: function (id) { return id ? (BY_ID[id] || null) : null; }
  };

  root.KUT_CATALOG = CATALOG;
  if (typeof module !== 'undefined' && module.exports) module.exports = CATALOG;
})(typeof globalThis !== 'undefined' ? globalThis : this);
