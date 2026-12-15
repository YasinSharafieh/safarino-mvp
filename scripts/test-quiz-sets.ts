/**
 * The curated question bank — twenty complete questionnaires.
 *
 * The «کجا برویم؟» door promises one whole set of ten four-choice questions,
 * drawn at random, where every option carries a real taste weight and a plain
 * sentence said back to the traveller. These checks pin that promise, so a
 * hand-edit to the bank can never quietly break the quiz or the ranking.
 */
import { QUIZ_SETS, drawQuizSet, drawMixedQuiz, findQuizSet } from "../lib/quiz-sets";
import { localAnalysis, sanitizeAnalysis, sanitizeQuestions } from "../lib/quiz-ai";
import { scoreAnswers, drawQuestions } from "../lib/start-flow";
import { DISCOVER_MOODS } from "../lib/discover";

let failures = 0;
function check(label: string, ok: boolean, extra = "") {
  console.log(`  ${ok ? "ok  " : "fail"} ${label}${extra ? ` — ${extra}` : ""}`);
  if (!ok) failures += 1;
}

const MOODS = new Set<string>(DISCOVER_MOODS);
const LATIN = /[A-Za-z]/;

console.log("The bank is twenty complete questionnaires");
check("exactly twenty sets", QUIZ_SETS.length === 20, String(QUIZ_SETS.length));
check("the set slugs are unique", new Set(QUIZ_SETS.map((set) => set.id)).size === QUIZ_SETS.length);
check("every set has a title and an intro", QUIZ_SETS.every((set) => set.title.trim().length > 0 && set.intro.trim().length > 0));
check("every set has exactly ten questions", QUIZ_SETS.every((set) => set.questions.length === 10), QUIZ_SETS.map((set) => set.questions.length).join(","));

console.log("Every question is a clean four-choice question");
const allQuestions = QUIZ_SETS.flatMap((set) => set.questions);
check("two hundred questions in all", allQuestions.length === 200, String(allQuestions.length));
check("every question has a key and a prompt", allQuestions.every((q) => q.key.trim().length > 0 && q.prompt.trim().length > 0));
check("every question has four options", allQuestions.every((q) => q.options.length === 4));
check("keys are unique inside each set", QUIZ_SETS.every((set) => new Set(set.questions.map((q) => q.key)).size === set.questions.length));
check("option ids are unique inside each question", allQuestions.every((q) => new Set(q.options.map((o) => o.id)).size === q.options.length));
check("every option has a label and a hint", allQuestions.every((q) => q.options.every((o) => o.label.trim().length > 0 && (o.hint ?? "").trim().length > 0)));

console.log("Every option carries a real taste weight and a plain-language read");
check("every option has at least one weight", allQuestions.every((q) => q.options.every((o) => Object.keys(o.weights).length >= 1)));
check("weights only mention the seven tastes", allQuestions.every((q) => q.options.every((o) => Object.keys(o.weights).every((mood) => MOODS.has(mood)))));
check("every weight is a non-zero small number", allQuestions.every((q) => q.options.every((o) => Object.values(o.weights).every((weight) => Number.isFinite(weight) && weight !== 0 && Math.abs(weight) <= 3))));
check("every option carries a reveal sentence", allQuestions.every((q) => q.options.every((o) => (o.reveals ?? "").trim().length >= 8)));
check("no reveal leaks a Latin word", allQuestions.every((q) => q.options.every((o) => !LATIN.test(o.reveals ?? ""))));

console.log("The reveal survives the AI sanitiser, and the set ranks a taste");
const sample = QUIZ_SETS[0];
const cleaned = sanitizeQuestions(sample.questions, 10);
check("a whole set survives sanitising", cleaned.length === 10, String(cleaned.length));
check("the reveal is kept by the sanitiser", cleaned.every((q, qi) => q.options.every((o, oi) => (o.reveals ?? "") === (sample.questions[qi].options[oi].reveals ?? ""))));
const answered = Object.fromEntries(sample.questions.map((q) => [q.key, q.options[0].id]));
const result = scoreAnswers(sample.questions, answered);
check("a full set always ranks at least one taste", result.moods.length >= 1 && result.headline.length > 0);

console.log("Drawing a set is random, repeat-free and always valid");
const drawn = drawQuizSet(() => 0.5);
check("a drawn set is a real one", QUIZ_SETS.some((set) => set.id === drawn.id));
check("the drawn set has ten questions", drawn.questions.length === 10);
const avoided = drawQuizSet(Math.random, drawn.id);
check("the last set is never drawn twice in a row", avoided.id !== drawn.id, `${drawn.id} → ${avoided.id}`);
check("a set is found by its slug", findQuizSet(drawn.id)?.id === drawn.id);
check("an unknown slug finds nothing", findQuizSet("no-such-set") === undefined);
check("the legacy loose pool still works for other flows", drawQuestions(Math.random, 5).length === 5);

console.log("Mixed rounds draw ten different themes and preserve their exact answers");
for (let i = 0; i < 100; i++) {
  const mixed = drawMixedQuiz();
  const ids = mixed.questions.map((q) => q.key.split("::")[0]);
  if (mixed.questions.length !== 10 || new Set(ids).size !== 10 || new Set(mixed.questions.map(q => q.key)).size !== 10 || !mixed.questions.every(q => { const [set, key] = q.key.split("::"); const original = findQuizSet(set)?.questions.find(x => x.key === key); return original && JSON.stringify(original.options) === JSON.stringify(q.options); })) failures++;
}
check("100 draws have ten unique themes and authentic options", failures === 0);

const forest = localAnalysis([], {}, { origin: "تهران", travellers: 2, budgetMillions: 20, days: 5, freeText: "جنگل و طبیعت سبز را دوست دارم" });
const desert = localAnalysis([], {}, { origin: "تهران", travellers: 2, budgetMillions: 20, days: 5, freeText: "کویر و آسمان پرستاره را دوست دارم" });
check("free-text fallback reads the traveller's actual preference", forest.moods.includes("طبیعت") && desert.moods.includes("کویری"));
check("free-text fallback preserves selected days and excludes origin", forest.days === 5 && forest.cities.every((city) => city.name !== "تهران"));
const modelDisagrees = sanitizeAnalysis({ days: 3, budgetMillions: 99, cities: [{ name: "یزد", reason: "معماری" }] }, { origin: "تهران", travellers: 2, budgetMillions: 20, days: 5, fallback: forest });
check("selected days and budget win over AI guesses", modelDisagrees.days === 5 && modelDisagrees.budgetMillions === 20);
check("cost estimate uses selected days", (modelDisagrees.cities[0]?.estimatedToman ?? 0) > 0);


if (failures) {
  console.error(`\n❌ ${failures} بررسی شکست خورد`);
  process.exit(1);
}
console.log("\n✅ بیست مجموعهٔ ده‌سؤالی، هر گزینه با وزن و تحلیل، سالم‌اند");
