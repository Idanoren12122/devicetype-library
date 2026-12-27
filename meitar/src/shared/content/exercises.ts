/**
 * Built-in exercise library. Ids are stable forever: users' history points at them.
 *
 * Conventions
 * - `equipment`: everything listed is REQUIRED (AND, not OR). `bodyweight` is available to everyone.
 * - `load`: two dumbbells / plates on two arms / two cable stacks = perSide; one implement or one stack = total.
 *   `bodyweight` = the number logged, if any, is added load. Band work also uses it: resistance in kg is unknown.
 * - `primary` counts as one direct set, `secondary` as half a set.
 * - `aliases` feed the text parser. An alias belongs to exactly one exercise; generic gym words go to the
 *   most typical variation (enforced by tests/unit/exercises.test.ts).
 */
import type { Area, Equipment, LibraryExercise, Muscle, Pattern } from '../model';

/** [Hebrew, English] */
type Pair = readonly [he: string, en: string];

interface Def {
  eq: Equipment[];
  p: Muscle[];
  s?: Muscle[];
  /** Areas under notable load. */
  st?: Area[];
  stab: 1 | 2 | 3 | 4 | 5;
  load: LibraryExercise['load'];
  inc: number;
  compound?: true;
  uni?: true;
  cues: Pair[];
  bad: Pair[];
  alt: string[];
}

const split = (pairs: Pair[]) => ({ he: pairs.map((x) => x[0]), en: pairs.map((x) => x[1]) });

const ex = (id: string, pattern: Pattern, he: string, en: string, aliases: string[], d: Def): LibraryExercise => ({
  id, name: { he, en }, aliases, pattern,
  compound: d.compound ?? false, unilateral: d.uni ?? false,
  equipment: d.eq, primary: d.p, secondary: d.s ?? [], stresses: d.st ?? [],
  stability: d.stab, load: d.load, increment: d.inc,
  cues: split(d.cues), mistakes: split(d.bad), alternatives: d.alt,
});

export const EXERCISES: LibraryExercise[] = [
  /* ---------------------------------------------------------- incline press */
  ex('incline-machine-press', 'incline_press', 'לחיצת חזה עליון במכונה', 'Incline machine press',
    ['חזה עליון', 'לחיצת חזה עליון', 'חזה עליון במכונה', 'לחיצה בשיפוע במכונה', 'incline machine', 'incline chest press', 'upper chest press', 'upper chest'], {
      eq: ['machine'], p: ['chest_upper'], s: ['chest', 'front_delts', 'triceps'], st: ['shoulder'], stab: 5, load: 'total', inc: 5, compound: true,
      cues: [
        ['לכוון את המושב כך שהידיות יהיו בגובה החלק העליון של החזה', 'Set the seat so the handles line up with the upper chest'],
        ['לשמור את השכמות משוכות מעט לאחור ולמטה, צמודות למשענת', 'Keep the shoulder blades slightly back and down against the pad'],
        ['להחזיק מרפקים בזווית של כ-45–60 מעלות מהגוף', 'Keep the elbows roughly 45–60° from the torso'],
        ['להוריד בשליטה עד מתיחה נוחה בחזה ואז ללחוץ', 'Lower under control to a comfortable chest stretch, then press'],
      ],
      bad: [
        ['מושב נמוך מדי שהופך את התנועה ללחיצת כתפיים', 'Seat too low, turning it into a shoulder press'],
        ['קיצור טווח התנועה בחלק התחתון כדי להעמיס יותר', 'Cutting the bottom of the range short to use more weight'],
      ],
      alt: ['incline-dumbbell-press', 'incline-smith-press', 'low-to-high-cable-fly', 'machine-chest-press'],
    }),
  ex('incline-dumbbell-press', 'incline_press', 'לחיצת חזה עליון עם משקולות יד', 'Incline dumbbell press',
    ['חזה עליון משקולות', 'חזה עליון עם משקולות', 'לחיצה בשיפוע עם משקולות', 'לחיצת משקולות בשיפוע', 'incline db press', 'incline dumbbell bench'], {
      eq: ['dumbbell', 'bench'], p: ['chest_upper'], s: ['chest', 'front_delts', 'triceps'], st: ['shoulder'], stab: 2, load: 'perSide', inc: 2, compound: true,
      cues: [
        ['לכוון את הספסל לשיפוע של כ-30 מעלות', 'Set the bench to about 30°'],
        ['להוריד את המשקולות לצידי החזה העליון, אמות מאונכות לרצפה', 'Lower the dumbbells beside the upper chest with vertical forearms'],
        ['לשמור כפות רגליים יציבות על הרצפה וישבן על הספסל', 'Keep the feet planted and the hips on the bench'],
      ],
      bad: [
        ['שיפוע תלול מדי שמעביר את רוב העבודה לכתף הקדמית', 'Bench too steep, shifting most of the work to the front delts'],
        ['הקשתת גב מוגזמת שהופכת את התנועה ללחיצה שטוחה', 'Arching so much that it becomes a flat press'],
        ['הפלת המשקולות מהר בירידה', 'Dropping quickly through the lowering phase'],
      ],
      alt: ['incline-machine-press', 'incline-smith-press', 'feet-elevated-push-up', 'low-to-high-cable-fly'],
    }),
  ex('incline-smith-press', 'incline_press', 'לחיצת חזה עליון בסמית׳', 'Incline Smith press',
    ['חזה עליון סמית', 'חזה עליון בסמית', 'לחיצה בשיפוע בסמית', 'סמית בשיפוע', 'incline smith', 'smith incline press', 'incline smith machine press'], {
      eq: ['smith', 'bench'], p: ['chest_upper'], s: ['chest', 'front_delts', 'triceps'], st: ['shoulder'], stab: 4, load: 'total', inc: 2.5, compound: true,
      cues: [
        ['למקם את הספסל כך שהמוט יורד אל החלק העליון של החזה', 'Position the bench so the bar comes down to the upper chest'],
        ['לכוון שיפוע של כ-30 מעלות', 'Use an incline of about 30°'],
        ['להגדיר מעצורי בטיחות מעט מתחת לנקודה הנמוכה', 'Set the safety stops just below the bottom position'],
        ['לשמור את שורש כף היד מעל המרפק לאורך התנועה', 'Keep the wrists stacked over the elbows throughout'],
      ],
      bad: [
        ['ספסל רחוק מדי כך שהמוט יורד לכיוון הצוואר', 'Bench placed so the bar lands toward the neck'],
        ['הקפצת המוט מהחזה', 'Bouncing the bar off the chest'],
      ],
      alt: ['incline-machine-press', 'incline-dumbbell-press', 'low-to-high-cable-fly', 'landmine-press'],
    }),
  ex('feet-elevated-push-up', 'incline_press', 'שכיבות סמיכה עם רגליים מוגבהות', 'Feet-elevated push-up',
    ['שכיבות סמיכה בשיפוע', 'שכיבות שמיכה רגליים למעלה', 'decline push up', 'feet elevated pushup'], {
      eq: ['bodyweight'], p: ['chest_upper'], s: ['chest', 'front_delts', 'triceps', 'abs'], st: ['shoulder', 'wrist'], stab: 2, load: 'bodyweight', inc: 2.5, compound: true,
      cues: [
        ['להניח את כפות הרגליים על משטח יציב בגובה 30–50 ס״מ', 'Place the feet on a stable surface 30–50 cm high'],
        ['לשמור קו ישר מהעקבים ועד הראש', 'Keep a straight line from heels to head'],
        ['להוריד את החזה אל בין הידיים ולדחוף את הרצפה', 'Lower the chest between the hands and push the floor away'],
      ],
      bad: [
        ['אגן שצונח וגב תחתון שנקשת', 'Letting the hips sag and the lower back arch'],
        ['הובלת הראש לרצפה לפני החזה', 'Leading with the head instead of the chest'],
      ],
      alt: ['incline-dumbbell-press', 'incline-machine-press', 'push-up'],
    }),

  /* ------------------------------------------------------- horizontal press */
  ex('machine-chest-press', 'horizontal_press', 'לחיצת חזה במכונה', 'Machine chest press',
    ['חזה במכונה', 'מכונת חזה', 'לחיצת חזה מכונה', 'חזה ישר במכונה', 'chest press', 'chest press machine', 'seated chest press'], {
      eq: ['machine'], p: ['chest'], s: ['chest_upper', 'front_delts', 'triceps'], st: ['shoulder'], stab: 5, load: 'total', inc: 5, compound: true,
      cues: [
        ['לכוון את המושב כך שהידיות יהיו בגובה אמצע החזה', 'Set the seat so the handles are at mid-chest height'],
        ['להצמיד את הגב העליון למשענת ולשמור חזה פתוח', 'Keep the upper back on the pad and the chest open'],
        ['ללחוץ עד כמעט יישור מרפקים ולחזור לאט', 'Press to nearly straight elbows and return slowly'],
      ],
      bad: [
        ['גלגול כתפיים קדימה בסוף הלחיצה', 'Rolling the shoulders forward at the end of the press'],
        ['הנחת המשקל על הערימה בין חזרות ואיבוד המתח', 'Resting the stack between reps and losing tension'],
      ],
      alt: ['dumbbell-bench-press', 'barbell-bench-press', 'push-up', 'pec-deck'],
    }),
  ex('barbell-bench-press', 'horizontal_press', 'לחיצת חזה עם מוט', 'Barbell bench press',
    ['לחיצת חזה', 'בנץ', 'בנץ פרס', 'חזה מוט', 'לחיצת חזה מוט', 'חזה ישר', 'bench', 'bench press', 'flat bench'], {
      eq: ['barbell', 'bench'], p: ['chest'], s: ['chest_upper', 'front_delts', 'triceps'], st: ['shoulder', 'wrist'], stab: 2, load: 'total', inc: 2.5, compound: true,
      cues: [
        ['לכווץ שכמות לאחור ולמטה לפני הוצאת המוט', 'Pull the shoulder blades back and down before unracking'],
        ['להוריד את המוט אל החלק התחתון של החזה, אמות מאונכות', 'Lower the bar to the lower chest with vertical forearms'],
        ['ללחוץ מעלה ומעט לאחור, אל מעל הכתפיים', 'Press up and slightly back, finishing over the shoulders'],
        ['להיעזר במעצורי בטיחות או בשותף בסטים קרובים לכשל', 'Use safety pins or a spotter on sets close to failure'],
      ],
      bad: [
        ['מרפקים פתוחים ב-90 מעלות מהגוף', 'Flaring the elbows to 90° from the torso'],
        ['הקפצת המוט מהחזה', 'Bouncing the bar off the chest'],
        ['הרמת הישבן מהספסל', 'Lifting the hips off the bench'],
      ],
      alt: ['dumbbell-bench-press', 'machine-chest-press', 'push-up', 'dumbbell-floor-press'],
    }),
  ex('dumbbell-bench-press', 'horizontal_press', 'לחיצת חזה עם משקולות יד', 'Dumbbell bench press',
    ['חזה משקולות', 'חזה עם משקולות', 'לחיצת חזה משקולות', 'לחיצת חזה עם משקולות', 'db bench', 'db bench press', 'dumbbell press', 'flat dumbbell press'], {
      eq: ['dumbbell', 'bench'], p: ['chest'], s: ['chest_upper', 'front_delts', 'triceps'], st: ['shoulder'], stab: 2, load: 'perSide', inc: 2, compound: true,
      cues: [
        ['להוריד את המשקולות לצידי אמצע החזה עד מתיחה נוחה', 'Lower the dumbbells beside mid-chest to a comfortable stretch'],
        ['לשמור שורש כף יד ישר מעל המרפק', 'Keep the wrists straight and stacked over the elbows'],
        ['ללחוץ מעלה ומעט פנימה בלי להקיש את המשקולות', 'Press up and slightly in without clanging the dumbbells'],
      ],
      bad: [
        ['עצירה גבוהה הרחק מעל החזה', 'Stopping the descent well above the chest'],
        ['הנפת המשקולות למקום בסיבוב כתפיים במקום בעזרת הברכיים', 'Hauling the dumbbells into place with the shoulders instead of using the knees'],
      ],
      alt: ['machine-chest-press', 'barbell-bench-press', 'dumbbell-floor-press', 'push-up'],
    }),
  ex('dumbbell-floor-press', 'horizontal_press', 'לחיצת חזה מהרצפה עם משקולות', 'Dumbbell floor press',
    ['לחיצת רצפה', 'לחיצה מהרצפה', 'חזה על הרצפה', 'floor press', 'db floor press'], {
      eq: ['dumbbell'], p: ['chest', 'triceps'], s: ['front_delts'], stab: 3, load: 'perSide', inc: 2, compound: true,
      cues: [
        ['לשכב עם ברכיים כפופות וכפות רגליים על הרצפה', 'Lie with knees bent and feet flat'],
        ['להוריד עד שהחלק האחורי של הזרוע נוגע ברצפה בעדינות', 'Lower until the back of the upper arm gently touches the floor'],
        ['לעצור לרגע וללחוץ בלי תנופה', 'Pause briefly, then press without momentum'],
      ],
      bad: [
        ['הטחת המרפקים ברצפה', 'Slamming the elbows into the floor'],
        ['פתיחת מרפקים רחבה מדי', 'Flaring the elbows too wide'],
      ],
      alt: ['dumbbell-bench-press', 'push-up', 'machine-chest-press'],
    }),
  ex('push-up', 'horizontal_press', 'שכיבות סמיכה', 'Push-up',
    ['שכיבת סמיכה', 'שכיבות שמיכה', 'פוש אפ', 'pushup', 'push ups', 'pushups', 'press up'], {
      eq: ['bodyweight'], p: ['chest'], s: ['triceps', 'front_delts', 'abs'], st: ['shoulder', 'wrist'], stab: 2, load: 'bodyweight', inc: 2.5, compound: true,
      cues: [
        ['להניח ידיים מעט רחב מהכתפיים', 'Place the hands slightly wider than the shoulders'],
        ['לכווץ בטן וישבן ולשמור גוף ישר', 'Brace the abs and glutes and keep the body straight'],
        ['להוריד עד שהחזה קרוב לרצפה, מרפקים באלכסון לאחור', 'Lower until the chest is near the floor, elbows angled back'],
        ['להקל: ידיים על ספסל. להקשות: גומייה או משקל על הגב העליון', 'Easier: hands on a bench. Harder: a band or load on the upper back'],
      ],
      bad: [
        ['אגן צונח או מורם', 'Hips sagging or piking up'],
        ['חצאי חזרות', 'Half reps'],
      ],
      alt: ['dumbbell-bench-press', 'machine-chest-press', 'dumbbell-floor-press', 'feet-elevated-push-up'],
    }),
  ex('dips', 'horizontal_press', 'מקבילים', 'Dips',
    ['דיפס', 'מקבילים חזה', 'שקיעות במקבילים', 'dip', 'chest dips', 'parallel bar dips'], {
      eq: ['pullup_bar', 'bodyweight'], p: ['chest', 'triceps'], s: ['front_delts'], st: ['shoulder', 'elbow'], stab: 2, load: 'bodyweight', inc: 2.5, compound: true,
      cues: [
        ['להטות את הגו מעט קדימה להדגשת החזה', 'Lean the torso slightly forward to emphasize the chest'],
        ['לרדת עד שהזרוע מקבילה בערך לרצפה, או עד הטווח הנוח לכתף', 'Descend until the upper arms are about parallel, or as far as the shoulders tolerate'],
        ['לשמור כתפיים רחוקות מהאוזניים', 'Keep the shoulders away from the ears'],
      ],
      bad: [
        ['צניחה מהירה לתחתית', 'Dropping fast into the bottom'],
        ['העמקה מעבר לטווח שבו הכתף מתגלגלת קדימה', 'Going so deep that the shoulders roll forward'],
      ],
      alt: ['machine-chest-press', 'push-up', 'close-grip-bench-press', 'machine-triceps-extension'],
    }),
  ex('close-grip-bench-press', 'horizontal_press', 'לחיצת חזה באחיזה צרה', 'Close-grip bench press',
    ['אחיזה צרה', 'לחיצה צרה', 'בנץ צר', 'יד אחורית עם מוט בלחיצה', 'close grip bench', 'cgbp', 'narrow grip bench'], {
      eq: ['barbell', 'bench'], p: ['triceps', 'chest'], s: ['front_delts', 'chest_upper'], st: ['shoulder', 'elbow', 'wrist'], stab: 2, load: 'total', inc: 2.5, compound: true,
      cues: [
        ['לאחוז בערך ברוחב הכתפיים', 'Grip the bar at about shoulder width'],
        ['לשמור מרפקים קרובים יחסית לגוף', 'Keep the elbows fairly close to the torso'],
        ['לגעת בחלק התחתון של החזה וללחוץ עד יישור', 'Touch the lower chest and press to lockout'],
      ],
      bad: [
        ['אחיזה צרה מדי שמכופפת את שורש כף היד', 'Gripping so narrow that the wrists bend sideways'],
        ['ניתוק השכמות מהספסל', 'Losing upper-back contact with the bench'],
      ],
      alt: ['barbell-bench-press', 'dumbbell-floor-press', 'dips', 'machine-triceps-extension'],
    }),

  /* -------------------------------------------------------------------- fly */
  ex('pec-deck', 'fly', 'פרפר במכונה', 'Pec deck',
    ['פרפר', 'פק דק', 'מכונת פרפר', 'פרפר חזה', 'machine fly', 'pec fly', 'chest fly', 'butterfly'], {
      eq: ['machine'], p: ['chest'], s: ['chest_upper', 'front_delts'], st: ['shoulder'], stab: 5, load: 'total', inc: 5,
      cues: [
        ['לכוון מושב כך שהידיות בגובה אמצע החזה', 'Set the seat so the handles are at mid-chest height'],
        ['לשמור כיפוף קל וקבוע במרפק', 'Keep a slight, constant elbow bend'],
        ['לפתוח עד מתיחה נוחה ולסגור בתנועת חיבוק', 'Open to a comfortable stretch, then close in a hugging arc'],
      ],
      bad: [
        ['פתיחה מעבר לטווח הנוח של הכתף', 'Opening past the comfortable shoulder range'],
        ['ניתוק הגב מהמשענת כדי לסיים חזרה', 'Coming off the pad to finish a rep'],
      ],
      alt: ['cable-fly', 'dumbbell-fly', 'low-to-high-cable-fly', 'machine-chest-press'],
    }),
  ex('cable-fly', 'fly', 'פרפר בכבלים', 'Cable fly',
    ['קרוס אובר', 'קרוס', 'פרפר בפולי', 'פרפר כבלים', 'crossover', 'cable crossover', 'cable chest fly'], {
      eq: ['cable'], p: ['chest'], s: ['chest_upper', 'front_delts'], st: ['shoulder'], stab: 3, load: 'perSide', inc: 2.5,
      cues: [
        ['לכוון את הגלגלות בערך לגובה הכתפיים', 'Set the pulleys at about shoulder height'],
        ['לעמוד בפסיעה קדימה עם גו יציב', 'Stand in a split stance with a steady torso'],
        ['לקרב את הזרועות זו לזו מול החזה, מרפקים כפופים קלות', 'Bring the upper arms together in front of the chest with soft elbows'],
      ],
      bad: [
        ['כיפוף ויישור מרפקים שהופכים את התרגיל ללחיצה', 'Bending and straightening the elbows, turning it into a press'],
        ['הטלת משקל הגוף קדימה', 'Throwing body weight forward'],
      ],
      alt: ['pec-deck', 'dumbbell-fly', 'low-to-high-cable-fly', 'machine-chest-press'],
    }),
  ex('low-to-high-cable-fly', 'fly', 'פרפר בכבלים מלמטה למעלה', 'Low-to-high cable fly',
    ['פרפר מלמטה', 'פרפר חזה עליון', 'קרוס מלמטה', 'קרוס אובר מלמטה', 'low to high fly', 'low cable fly', 'incline cable fly'], {
      eq: ['cable'], p: ['chest_upper'], s: ['chest', 'front_delts'], st: ['shoulder'], stab: 3, load: 'perSide', inc: 2.5,
      cues: [
        ['לכוון את הגלגלות לנקודה נמוכה', 'Set the pulleys low'],
        ['להניף את הזרועות מעלה ופנימה עד גובה הסנטר בערך', 'Sweep the arms up and in to about chin height'],
        ['לשמור כיפוף קל קבוע במרפק וכתפיים נמוכות', 'Keep a slight fixed elbow bend and the shoulders down'],
      ],
      bad: [
        ['הרמה קדמית ישרה במקום קירוב הזרועות', 'Doing a straight front raise instead of bringing the arms together'],
        ['משקל כבד מדי שמחייב תנופה מהגב', 'Using so much weight that the back has to swing'],
      ],
      alt: ['cable-fly', 'pec-deck', 'incline-machine-press', 'incline-dumbbell-press'],
    }),
  ex('dumbbell-fly', 'fly', 'פרפר עם משקולות יד', 'Dumbbell fly',
    ['פרפר משקולות', 'פרפר עם משקולות', 'פרפר על ספסל', 'db fly', 'dumbbell flyes', 'dumbbell chest fly'], {
      eq: ['dumbbell', 'bench'], p: ['chest'], s: ['front_delts'], st: ['shoulder'], stab: 2, load: 'perSide', inc: 2,
      cues: [
        ['להתחיל מעל החזה עם מרפקים כפופים קלות', 'Start above the chest with slightly bent elbows'],
        ['לפתוח לצדדים לאט עד מתיחה נוחה', 'Open slowly to a comfortable stretch'],
        ['לסגור באותה קשת בלי לשנות את זווית המרפק', 'Close along the same arc without changing the elbow angle'],
      ],
      bad: [
        ['מרפקים ישרים לגמרי תחת עומס', 'Locking the elbows straight under load'],
        ['ירידה עמוקה ומהירה מדי', 'Lowering too deep and too fast'],
      ],
      alt: ['pec-deck', 'cable-fly', 'dumbbell-bench-press'],
    }),

  /* --------------------------------------------------------- vertical press */
  ex('machine-shoulder-press', 'vertical_press', 'לחיצת כתפיים במכונה', 'Machine shoulder press',
    ['לחיצת כתפיים', 'כתפיים במכונה', 'לחיצת כתף', 'לחיצת כתפיים מכונה', 'shoulder press', 'shoulder press machine'], {
      eq: ['machine'], p: ['front_delts'], s: ['side_delts', 'triceps', 'chest_upper'], st: ['shoulder'], stab: 5, load: 'total', inc: 5, compound: true,
      cues: [
        ['לכוון מושב כך שהידיות מתחילות בערך בגובה הכתפיים', 'Set the seat so the handles start around shoulder height'],
        ['להביא מרפקים מעט לפני הגוף ולא ישר לצדדים', 'Keep the elbows slightly in front of the body, not straight out to the sides'],
        ['ללחוץ בלי לנתק את הגב מהמשענת', 'Press without the back leaving the pad'],
      ],
      bad: [
        ['הקשתת הגב התחתון כדי להשלים חזרה', 'Arching the lower back to finish a rep'],
        ['עצירה הרבה לפני התחתית הנוחה', 'Stopping well short of a comfortable bottom position'],
      ],
      alt: ['dumbbell-shoulder-press', 'overhead-press', 'landmine-press', 'band-overhead-press'],
    }),
  ex('dumbbell-shoulder-press', 'vertical_press', 'לחיצת כתפיים עם משקולות יד', 'Dumbbell shoulder press',
    ['כתפיים משקולות', 'לחיצת כתפיים משקולות', 'לחיצת כתפיים עם משקולות', 'db shoulder press', 'seated dumbbell press', 'dumbbell overhead press'], {
      eq: ['dumbbell', 'bench'], p: ['front_delts'], s: ['side_delts', 'triceps', 'chest_upper'], st: ['shoulder'], stab: 2, load: 'perSide', inc: 2, compound: true,
      cues: [
        ['לשבת עם משענת כמעט זקופה, בטן אסופה', 'Sit with a nearly upright backrest and a braced trunk'],
        ['להוריד עד שהמשקולות בגובה האוזניים או הכתפיים', 'Lower until the dumbbells are at ear to shoulder height'],
        ['ללחוץ מעל הכתפיים, אמות מאונכות לרצפה', 'Press over the shoulders with vertical forearms'],
      ],
      bad: [
        ['הישענות לאחור שהופכת ללחיצת חזה עליון', 'Leaning back until it becomes an incline press'],
        ['קיצור טווח בגלל משקל כבד מדי', 'Shortening the range because the weight is too heavy'],
      ],
      alt: ['machine-shoulder-press', 'overhead-press', 'landmine-press', 'band-overhead-press'],
    }),
  ex('overhead-press', 'vertical_press', 'לחיצת כתפיים עם מוט בעמידה', 'Barbell overhead press',
    ['לחיצה מעל הראש', 'לחיצת כתפיים מוט', 'לחיצת כתפיים עם מוט', 'מיליטרי פרס', 'ohp', 'military press', 'standing press', 'barbell shoulder press'], {
      eq: ['barbell'], p: ['front_delts'], s: ['side_delts', 'triceps', 'chest_upper', 'abs'], st: ['shoulder', 'lower_back', 'wrist'], stab: 1, load: 'total', inc: 2.5, compound: true,
      cues: [
        ['להתחיל עם המוט על הכתפיים, אחיזה מעט רחבה מהן', 'Start with the bar at the shoulders, grip just outside them'],
        ['לכווץ ישבן ובטן לפני כל לחיצה', 'Squeeze the glutes and brace before every rep'],
        ['להזיז את הראש מעט לאחור ולהעביר את המוט קרוב לפנים', 'Move the head slightly back and keep the bar path close to the face'],
        ['לסיים עם המוט מעל מרכז כף הרגל', 'Finish with the bar over the middle of the foot'],
      ],
      bad: [
        ['הישענות מוגזמת לאחור', 'Leaning back excessively'],
        ['דחיפת המוט קדימה סביב הראש', 'Pushing the bar forward around the head'],
      ],
      alt: ['dumbbell-shoulder-press', 'machine-shoulder-press', 'landmine-press'],
    }),
  ex('landmine-press', 'vertical_press', 'לחיצת לנדמיין', 'Landmine press',
    ['לנדמיין', 'לחיצת כתף בלנדמיין', 'landmine', 'single arm landmine press'], {
      eq: ['barbell'], p: ['front_delts', 'chest_upper'], s: ['triceps', 'obliques'], stab: 2, load: 'total', inc: 2.5, compound: true, uni: true,
      cues: [
        ['לעמוד עם קצה המוט מול הכתף, גו נוטה מעט קדימה', 'Stand with the bar end in front of the shoulder and a slight forward lean'],
        ['ללחוץ קדימה ומעלה לאורך הקשת של המוט', 'Press forward and up along the bar’s arc'],
        ['לאפשר לשכמה לנוע קדימה בסוף הלחיצה', 'Let the shoulder blade move forward at the top'],
      ],
      bad: [
        ['סיבוב הגו כדי לעזור ללחיצה', 'Twisting the torso to help the press'],
        ['הקשתת הגב התחתון', 'Arching the lower back'],
      ],
      alt: ['machine-shoulder-press', 'dumbbell-shoulder-press', 'incline-machine-press'],
    }),
  ex('band-overhead-press', 'vertical_press', 'לחיצת כתפיים עם גומייה', 'Band overhead press',
    ['כתפיים עם גומייה', 'לחיצת כתפיים גומיה', 'band shoulder press'], {
      eq: ['band'], p: ['front_delts'], s: ['side_delts', 'triceps'], st: ['shoulder'], stab: 2, load: 'bodyweight', inc: 1, compound: true,
      cues: [
        ['לעמוד על הגומייה ברוחב האגן ולוודא שהיא מקובעת', 'Stand on the band at hip width and check that it is secure'],
        ['להתחיל עם הידיים ליד הכתפיים', 'Start with the hands beside the shoulders'],
        ['ללחוץ מעל הראש ולהחזיר לאט נגד הגומייה', 'Press overhead and return slowly against the band'],
      ],
      bad: [
        ['הקשתת הגב התחתון בחלק העליון', 'Arching the lower back at the top'],
        ['לתת לגומייה להחזיר את הידיים במהירות', 'Letting the band snap the hands back down'],
      ],
      alt: ['dumbbell-shoulder-press', 'machine-shoulder-press', 'landmine-press'],
    }),

  /* ---------------------------------------------------------- vertical pull */
  ex('lat-pulldown', 'vertical_pull', 'פולי עליון', 'Lat pulldown',
    ['גב מלמעלה', 'משיכה מלמעלה', 'פולי עליון רחב', 'משיכת פולי עליון', 'לט פולדאון', 'pulldown', 'lat pull down', 'wide grip pulldown'], {
      eq: ['cable'], p: ['lats'], s: ['upper_back', 'biceps', 'rear_delts'], st: ['shoulder'], stab: 4, load: 'total', inc: 5, compound: true,
      cues: [
        ['לאחוז מעט רחב מהכתפיים ולקבע את הירכיים מתחת לכריות', 'Grip slightly wider than the shoulders and lock the thighs under the pads'],
        ['למשוך את המרפקים מטה אל צידי הגוף עד שהמוט ליד החזה העליון', 'Drive the elbows down toward the sides until the bar is near the upper chest'],
        ['לחזור לאט עד יישור ידיים ומתיחה בגב', 'Return slowly to straight arms and a full lat stretch'],
      ],
      bad: [
        ['נדנוד הגו לאחור כדי להוריד את המשקל', 'Rocking the torso back to move the weight'],
        ['משיכה אל מאחורי העורף', 'Pulling behind the neck'],
        ['קיצור החלק העליון של התנועה', 'Cutting the top of the range short'],
      ],
      alt: ['neutral-grip-pulldown', 'pull-up', 'single-arm-pulldown', 'band-pulldown'],
    }),
  ex('neutral-grip-pulldown', 'vertical_pull', 'פולי עליון באחיזה ניטרלית', 'Neutral-grip pulldown',
    ['פולי עליון צר', 'פולי עליון אחיזה צרה', 'גב מלמעלה צר', 'פולי עליון ניטרלי', 'neutral pulldown', 'close grip pulldown', 'v bar pulldown'], {
      eq: ['cable'], p: ['lats'], s: ['upper_back', 'biceps', 'forearms'], stab: 4, load: 'total', inc: 5, compound: true,
      cues: [
        ['לאחוז כשכפות הידיים זו מול זו', 'Use a grip with the palms facing each other'],
        ['להוביל עם המרפקים מטה ולפני הגוף', 'Lead with the elbows down and in front of the body'],
        ['לאפשר לשכמות לעלות בחלק העליון ואז להוריד אותן במשיכה', 'Let the shoulder blades rise at the top, then draw them down as you pull'],
      ],
      bad: [
        ['הישענות מוגזמת לאחור שהופכת לחתירה', 'Leaning back so far that it becomes a row'],
        ['משיכה בעיקר בכפיפת מרפקים', 'Pulling mostly by curling the elbows'],
      ],
      alt: ['lat-pulldown', 'single-arm-pulldown', 'pull-up', 'band-pulldown'],
    }),
  ex('single-arm-pulldown', 'vertical_pull', 'פולי עליון ביד אחת', 'Single-arm pulldown',
    ['פולי עליון חד צדדי', 'גב מלמעלה יד אחת', 'גב מלמעלה חד צדדי', 'one arm pulldown', 'single arm lat pulldown', 'unilateral pulldown'], {
      eq: ['cable'], p: ['lats'], s: ['upper_back', 'biceps'], stab: 3, load: 'total', inc: 2.5, compound: true, uni: true,
      cues: [
        ['לשבת או לכרוע כך שהכבל בקו אלכסוני מול הכתף', 'Sit or kneel so the cable runs diagonally in front of the shoulder'],
        ['למשוך את המרפק אל כיס המכנס', 'Pull the elbow toward the hip pocket'],
        ['להתחיל בצד החלש ולהשוות חזרות', 'Start with the weaker side and match reps'],
      ],
      bad: [
        ['סיבוב והטיית הגו כדי להשלים את התנועה', 'Twisting or side-bending to finish the pull'],
        ['ויתור על המתיחה בחלק העליון', 'Skipping the stretch at the top'],
      ],
      alt: ['neutral-grip-pulldown', 'lat-pulldown', 'band-pulldown', 'single-arm-cable-row'],
    }),
  ex('pull-up', 'vertical_pull', 'מתח', 'Pull-up',
    ['עליות מתח', 'מתח רחב', 'פול אפ', 'pullup', 'pull ups', 'pullups', 'chin up'], {
      eq: ['pullup_bar', 'bodyweight'], p: ['lats'], s: ['upper_back', 'biceps', 'forearms'], st: ['shoulder', 'elbow'], stab: 2, load: 'bodyweight', inc: 2.5, compound: true,
      cues: [
        ['להתחיל מתלייה מלאה עם שליטה בכתפיים', 'Start from a full hang with controlled shoulders'],
        ['למשוך מרפקים מטה עד שהסנטר מעל המוט', 'Pull the elbows down until the chin clears the bar'],
        ['לרדת בשליטה עד יישור ידיים', 'Lower under control to straight arms'],
        ['להקל בעזרת גומייה או מכונת סיוע', 'Use a band or an assisted machine to make it easier'],
      ],
      bad: [
        ['תנופה מהרגליים', 'Kicking or swinging with the legs'],
        ['עצירה באמצע הירידה', 'Stopping halfway down'],
      ],
      alt: ['lat-pulldown', 'neutral-grip-pulldown', 'band-pulldown', 'inverted-row'],
    }),
  ex('straight-arm-pulldown', 'vertical_pull', 'פולאובר בכבל', 'Straight-arm pulldown',
    ['פולאובר בפולי', 'גב בידיים ישרות', 'פולי עליון ידיים ישרות', 'cable pullover', 'straight arm pushdown', 'lat prayer'], {
      eq: ['cable'], p: ['lats'], s: ['triceps', 'rear_delts'], stab: 3, load: 'total', inc: 2.5,
      cues: [
        ['להטות את הגו מעט קדימה מהאגן', 'Hinge slightly forward at the hips'],
        ['להוריד את המוט בקשת אל הירכיים עם מרפקים כפופים קלות', 'Sweep the bar down to the thighs with soft elbows'],
        ['לעלות לאט עד מתיחה בצידי הגב', 'Return slowly until the lats are stretched'],
      ],
      bad: [
        ['הפיכת התנועה לפשיטת מרפקים', 'Turning it into a triceps pushdown'],
        ['נדנוד הגו בכל חזרה', 'Rocking the torso on each rep'],
      ],
      alt: ['single-arm-pulldown', 'lat-pulldown', 'dumbbell-pullover', 'band-pulldown'],
    }),
  ex('dumbbell-pullover', 'vertical_pull', 'פולאובר עם משקולת', 'Dumbbell pullover',
    ['פולאובר', 'פולאובר משקולת', 'פולאובר על ספסל', 'pullover', 'db pullover'], {
      eq: ['dumbbell', 'bench'], p: ['lats'], s: ['chest', 'triceps'], st: ['shoulder'], stab: 3, load: 'total', inc: 2,
      cues: [
        ['לשכב על הספסל ולהחזיק משקולת אחת מעל החזה', 'Lie on the bench holding one dumbbell above the chest'],
        ['להוריד מאחורי הראש בקשת עד מתיחה נוחה', 'Lower it behind the head in an arc to a comfortable stretch'],
        ['לשמור צלעות למטה וכיפוף קבוע במרפקים', 'Keep the ribs down and the elbow bend fixed'],
      ],
      bad: [
        ['הקשתת הגב כדי להגיע נמוך יותר', 'Arching the back to reach lower'],
        ['כיפוף ויישור המרפקים במקום תנועה מהכתף', 'Bending and extending the elbows instead of moving at the shoulder'],
      ],
      alt: ['straight-arm-pulldown', 'lat-pulldown', 'pull-up', 'dumbbell-row'],
    }),
  ex('band-pulldown', 'vertical_pull', 'משיכה מלמעלה עם גומייה', 'Band pulldown',
    ['פולי עליון עם גומייה', 'גב מלמעלה עם גומייה', 'band lat pulldown', 'banded pulldown'], {
      eq: ['band'], p: ['lats'], s: ['upper_back', 'biceps'], stab: 3, load: 'bodyweight', inc: 1, compound: true,
      cues: [
        ['לקבע את הגומייה גבוה בעוגן יציב, למשל מעל דלת סגורה', 'Anchor the band high on something solid, such as over a closed door'],
        ['לכרוע ולמשוך את המרפקים אל צידי הגוף', 'Kneel and pull the elbows to the sides'],
        ['לעצור לרגע למטה ולחזור לאט עד מתיחה', 'Pause at the bottom and return slowly to a stretch'],
      ],
      bad: [
        ['עוגן לא יציב', 'Using an unstable anchor'],
        ['עמידה קרובה מדי כך שהגומייה רפויה בחלק העליון', 'Being so close that the band goes slack at the top'],
      ],
      alt: ['lat-pulldown', 'pull-up', 'single-arm-pulldown', 'band-row'],
    }),

  /* -------------------------------------------------------- horizontal pull */
  ex('seated-cable-row', 'horizontal_pull', 'חתירה בכבל בישיבה', 'Seated cable row',
    ['חתירה', 'פולי תחתון', 'חתירה בפולי', 'חתירה בכבל', 'חתירה בישיבה', 'cable row', 'seated row', 'row'], {
      eq: ['cable'], p: ['upper_back', 'lats'], s: ['biceps', 'rear_delts', 'traps'], stab: 4, load: 'total', inc: 5, compound: true,
      cues: [
        ['לשבת זקוף עם ברכיים כפופות קלות', 'Sit tall with slightly bent knees'],
        ['למשוך את הידית אל הבטן ולקרב שכמות', 'Pull the handle to the abdomen and draw the shoulder blades together'],
        ['לאפשר לשכמות לנוע קדימה בחזרה, בלי לעגל את הגב התחתון', 'Let the shoulder blades glide forward on the return without rounding the lower back'],
      ],
      bad: [
        ['נדנוד הגו קדימה ואחורה', 'Swinging the torso back and forth'],
        ['הרמת כתפיים לאוזניים', 'Shrugging toward the ears'],
      ],
      alt: ['chest-supported-row', 'low-row-machine', 'single-arm-cable-row', 'dumbbell-row'],
    }),
  ex('single-arm-cable-row', 'horizontal_pull', 'חתירה בכבל ביד אחת', 'Single-arm cable row',
    ['חתירה חד צדדית', 'חתירה יד אחת', 'חתירה ביד אחת', 'חתירה בפולי יד אחת', 'single arm row', 'one arm cable row', 'unilateral row'], {
      eq: ['cable'], p: ['lats', 'upper_back'], s: ['biceps', 'rear_delts', 'obliques'], stab: 3, load: 'total', inc: 2.5, compound: true, uni: true,
      cues: [
        ['להתייצב מול הכבל ולקבע את האגן קדימה', 'Set up facing the cable and keep the pelvis square'],
        ['למשוך את המרפק קרוב לגוף אל כיוון הירך', 'Pull the elbow close to the body toward the hip'],
        ['להאריך את היד קדימה בכל חזרה עד מתיחה בגב', 'Reach forward on every rep until the back stretches'],
      ],
      bad: [
        ['סיבוב הגו לאחור במקום משיכה מהגב', 'Rotating the torso back instead of pulling with the back'],
        ['משיכה גבוהה מדי עם מרפק פתוח כשהמטרה היא הרחב־גבי', 'Pulling high with a flared elbow when the lats are the target'],
      ],
      alt: ['dumbbell-row', 'seated-cable-row', 'low-row-machine', 'single-arm-pulldown'],
    }),
  ex('low-row-machine', 'horizontal_pull', 'חתירה מלמטה במכונה', 'Low row machine',
    ['חתירה מלמטה', 'גב מלמטה', 'חתירה נמוכה', 'לואו רואו', 'low row', 'plate loaded row', 'lever low row', 'hammer strength row'], {
      eq: ['plate_loaded'], p: ['lats', 'upper_back'], s: ['biceps', 'rear_delts', 'traps'], stab: 5, load: 'perSide', inc: 2.5, compound: true,
      cues: [
        ['לכוון מושב ומשענת כך שאפשר להגיע לידיות עם ידיים כמעט ישרות', 'Set the seat and pad so the handles are reached with nearly straight arms'],
        ['למשוך את המרפקים לאחור ומטה אל צידי הגוף', 'Pull the elbows back and down along the sides'],
        ['לרשום את המשקל שעל כל צד, בלי משקל הזרועות של המכונה', 'Log the plates on each side, excluding the machine’s own arms'],
        ['לשחרר לאט עד מתיחה מלאה', 'Release slowly to a full stretch'],
      ],
      bad: [
        ['ניתוק החזה מהמשענת כדי להשתמש בתנופה', 'Coming off the chest pad to use momentum'],
        ['הרמת הכתפיים בסוף המשיכה', 'Shrugging at the end of the pull'],
      ],
      alt: ['chest-supported-row', 'seated-cable-row', 'dumbbell-row', 't-bar-row'],
    }),
  ex('chest-supported-row', 'horizontal_pull', 'חתירה עם תמיכת חזה', 'Chest-supported row',
    ['חתירה במכונה', 'חתירה בתמיכת חזה', 'מכונת חתירה לגב', 'chest supported', 'machine row', 'supported row'], {
      eq: ['machine'], p: ['upper_back', 'lats'], s: ['rear_delts', 'biceps', 'traps'], stab: 5, load: 'total', inc: 5, compound: true,
      cues: [
        ['להצמיד את החזה לכרית לאורך כל הסט', 'Keep the chest on the pad for the whole set'],
        ['להוביל עם המרפקים לאחור ולקרב שכמות', 'Lead with the elbows and draw the shoulder blades together'],
        ['מרפקים רחבים מדגישים גב עליון, מרפקים קרובים מדגישים רחב־גבי', 'Wider elbows bias the upper back, tucked elbows bias the lats'],
      ],
      bad: [
        ['הרמת החזה מהכרית', 'Lifting the chest off the pad'],
        ['עצירה מוקדמת בלי מתיחה קדימה', 'Stopping early without reaching into the stretch'],
      ],
      alt: ['low-row-machine', 'seated-cable-row', 'dumbbell-row', 't-bar-row'],
    }),
  ex('t-bar-row', 'horizontal_pull', 'חתירת טי בר', 'T-bar row',
    ['טי בר', 'חתירה בטי בר', 't bar', 'tbar', 'tbar row'], {
      eq: ['plate_loaded'], p: ['upper_back', 'lats'], s: ['biceps', 'rear_delts', 'traps', 'lower_back'], st: ['lower_back'], stab: 2, load: 'total', inc: 2.5, compound: true,
      cues: [
        ['לכופף מהאגן עם גב ישר וברכיים רכות', 'Hinge at the hips with a flat back and soft knees'],
        ['למשוך אל הבטן העליונה', 'Pull toward the upper abdomen'],
        ['לשמור זווית גו קבועה לאורך הסט', 'Hold the same torso angle for the whole set'],
        ['אם הגב התחתון מוגבל, לבחור גרסה עם כרית חזה', 'If the lower back is limited, choose a chest-pad version'],
      ],
      bad: [
        ['התרוממות הדרגתית לעמידה ככל שמתעייפים', 'Gradually standing up as fatigue builds'],
        ['עיגול הגב התחתון', 'Rounding the lower back'],
      ],
      alt: ['chest-supported-row', 'low-row-machine', 'barbell-row', 'seated-cable-row'],
    }),
  ex('barbell-row', 'horizontal_pull', 'חתירה עם מוט', 'Barbell row',
    ['חתירה מוט', 'חתירה בהטיה', 'חתירת מוט בהטיית גו', 'bent over row', 'bb row', 'pendlay row'], {
      eq: ['barbell'], p: ['upper_back', 'lats'], s: ['biceps', 'rear_delts', 'traps', 'lower_back'], st: ['lower_back'], stab: 1, load: 'total', inc: 2.5, compound: true,
      cues: [
        ['להטות את הגו מהאגן לזווית שאפשר להחזיק בלי לעגל', 'Hinge to a torso angle you can hold without rounding'],
        ['לכווץ בטן ולהשאיר את המוט קרוב לירכיים', 'Brace and keep the bar close to the thighs'],
        ['למשוך אל הבטן ולהוריד בשליטה', 'Row to the abdomen and lower under control'],
      ],
      bad: [
        ['הנפת הגו כדי להרים את המוט', 'Heaving with the torso to lift the bar'],
        ['עיגול הגב התחתון תחת עומס', 'Rounding the lower back under load'],
      ],
      alt: ['chest-supported-row', 'dumbbell-row', 't-bar-row', 'seated-cable-row'],
    }),
  ex('dumbbell-row', 'horizontal_pull', 'חתירה עם משקולת יד', 'Dumbbell row',
    ['חתירה משקולת', 'חתירה עם משקולת', 'חתירה משקולות', 'חתירה על ספסל', 'db row', 'one arm dumbbell row', 'single arm dumbbell row'], {
      eq: ['dumbbell', 'bench'], p: ['lats', 'upper_back'], s: ['biceps', 'rear_delts', 'forearms'], stab: 3, load: 'total', inc: 2, compound: true, uni: true,
      cues: [
        ['להישען עם יד וברך על הספסל, או עם יד בלבד ורגליים יציבות', 'Support a hand and knee on the bench, or a hand only with both feet planted'],
        ['למשוך את המרפק אל כיוון האגן', 'Pull the elbow toward the hip'],
        ['להוריד עד מתיחה מלאה בלי לסובב את הגו', 'Lower to a full stretch without rotating the torso'],
      ],
      bad: [
        ['סיבוב הגו כדי להרים משקל כבד מדי', 'Twisting to lift a weight that is too heavy'],
        ['משיכה בעיקר מהיד הקדמית', 'Pulling mainly with the biceps'],
      ],
      alt: ['single-arm-cable-row', 'chest-supported-row', 'low-row-machine', 'band-row'],
    }),
  ex('inverted-row', 'horizontal_pull', 'חתירה הפוכה', 'Inverted row',
    ['מתח אוסטרלי', 'מתח שכיבה', 'חתירה במשקל גוף', 'australian pull up', 'bodyweight row'], {
      eq: ['smith', 'bodyweight'], p: ['upper_back', 'lats'], s: ['biceps', 'rear_delts'], stab: 2, load: 'bodyweight', inc: 2.5, compound: true,
      cues: [
        ['לקבע מוט בגובה המותניים ולהיתלות מתחתיו בגוף ישר', 'Fix a bar at about waist height and hang under it with a straight body'],
        ['למשוך את החזה אל המוט', 'Pull the chest to the bar'],
        ['להקל על ידי הגבהת המוט או כיפוף הברכיים', 'Raise the bar or bend the knees to make it easier'],
      ],
      bad: [
        ['אגן צונח', 'Letting the hips sag'],
        ['משיכת הסנטר במקום החזה', 'Reaching with the chin instead of the chest'],
      ],
      alt: ['seated-cable-row', 'dumbbell-row', 'band-row', 'chest-supported-row'],
    }),
  ex('band-row', 'horizontal_pull', 'חתירה עם גומייה', 'Band row',
    ['חתירה גומיה', 'חתירה בגומיה', 'banded row', 'resistance band row'], {
      eq: ['band'], p: ['upper_back', 'lats'], s: ['biceps', 'rear_delts'], stab: 3, load: 'bodyweight', inc: 1, compound: true,
      cues: [
        ['לקבע את הגומייה בעוגן יציב בגובה הבטן, או סביב כפות הרגליים בישיבה', 'Anchor the band at stomach height, or loop it around the feet while seated'],
        ['למשוך מרפקים לאחור ולעצור שנייה', 'Pull the elbows back and pause for a second'],
        ['לחזור לאט עד יישור ידיים', 'Return slowly to straight arms'],
      ],
      bad: [
        ['להישען לאחור במקום למשוך', 'Leaning back instead of pulling'],
        ['מתח התחלתי נמוך מדי', 'Starting with too little band tension'],
      ],
      alt: ['dumbbell-row', 'seated-cable-row', 'inverted-row', 'single-arm-cable-row'],
    }),

  /* --------------------------------------------------- lateral raise / rear */
  ex('machine-lateral-raise', 'lateral_raise', 'הרחקת כתפיים במכונה', 'Machine lateral raise',
    ['כתף צידית', 'כתף צדדית', 'כתף אמצעית', 'הרחקה לצדדים במכונה', 'כתף צידית במכונה', 'lateral raise machine', 'machine lateral', 'side delt machine'], {
      eq: ['machine'], p: ['side_delts'], s: ['front_delts', 'traps'], st: ['shoulder'], stab: 5, load: 'total', inc: 2.5,
      cues: [
        ['ליישר את ציר המכונה עם מפרק הכתף', 'Line the machine’s pivot up with the shoulder joint'],
        ['לדחוף עם המרפקים לצדדים ולא עם כפות הידיים', 'Push out with the elbows, not the hands'],
        ['להרים עד גובה הכתפיים בערך ולהוריד לאט', 'Raise to about shoulder height and lower slowly'],
      ],
      bad: [
        ['הרמת כתפיים לאוזניים', 'Shrugging toward the ears'],
        ['שימוש בתנופה בתחילת החזרה', 'Using momentum to start the rep'],
      ],
      alt: ['cable-lateral-raise', 'dumbbell-lateral-raise', 'band-lateral-raise'],
    }),
  ex('cable-lateral-raise', 'lateral_raise', 'הרחקת כתף בכבל', 'Cable lateral raise',
    ['הרחקת כתפיים בכבל', 'הרחקת כתפיים בפולי', 'כתף צידית בכבל', 'כתף צידית בפולי', 'הרחקה לצד בפולי', 'cable lateral', 'cable side raise'], {
      eq: ['cable'], p: ['side_delts'], s: ['front_delts', 'traps'], st: ['shoulder'], stab: 3, load: 'total', inc: 1.25, uni: true,
      cues: [
        ['לכוון את הגלגלת בין הברך לגובה כף היד', 'Set the pulley between knee and hand height'],
        ['להעביר את הכבל לפני הגוף או מאחוריו, לפי הנוחות בכתף', 'Run the cable in front of or behind the body, whichever feels better on the shoulder'],
        ['להרחיק את היד לצד ומעט קדימה עד גובה הכתף', 'Raise the arm out and slightly forward to shoulder height'],
      ],
      bad: [
        ['הטיית הגו כדי להשלים את התנועה', 'Leaning the torso to finish the rep'],
        ['לתת לערימה ליפול בירידה', 'Letting the stack drop on the way down'],
      ],
      alt: ['machine-lateral-raise', 'dumbbell-lateral-raise', 'band-lateral-raise'],
    }),
  ex('dumbbell-lateral-raise', 'lateral_raise', 'הרחקת כתפיים עם משקולות', 'Dumbbell lateral raise',
    ['הרחקות', 'הרחקה לצדדים', 'הרחקת כתפיים במשקולות', 'הרחקות לצדדים במשקולות', 'כתף צידית משקולות', 'כתף צידית עם משקולות', 'lateral raise', 'side raise', 'lateral raises', 'db lateral raise'], {
      eq: ['dumbbell'], p: ['side_delts'], s: ['front_delts', 'traps'], st: ['shoulder'], stab: 2, load: 'perSide', inc: 1,
      cues: [
        ['להרים לצדדים ומעט קדימה, מרפקים כפופים קלות', 'Raise out and slightly forward with soft elbows'],
        ['להוביל עם המרפק עד גובה הכתף בערך', 'Lead with the elbows to about shoulder height'],
        ['להוריד במשך כשתי שניות', 'Take about two seconds to lower'],
      ],
      bad: [
        ['הנפה מהאגן והברכיים', 'Swinging from the hips and knees'],
        ['סיבוב אגודל מטה בכוח למרות אי נוחות בכתף', 'Forcing the thumbs down despite shoulder discomfort'],
      ],
      alt: ['machine-lateral-raise', 'cable-lateral-raise', 'band-lateral-raise'],
    }),
  ex('band-lateral-raise', 'lateral_raise', 'הרחקת כתפיים עם גומייה', 'Band lateral raise',
    ['כתף צידית עם גומייה', 'הרחקות עם גומייה', 'banded lateral raise'], {
      eq: ['band'], p: ['side_delts'], s: ['front_delts', 'traps'], st: ['shoulder'], stab: 2, load: 'bodyweight', inc: 1,
      cues: [
        ['לעמוד על הגומייה ולאחוז בקצוות', 'Stand on the band and hold the ends'],
        ['להרים לצדדים עד גובה הכתפיים', 'Raise to the sides up to shoulder height'],
        ['לעצור לרגע למעלה ולהוריד לאט', 'Pause at the top and lower slowly'],
      ],
      bad: [
        ['גומייה חזקה מדי שמחייבת הרמת כתפיים', 'Using a band so strong that it forces a shrug'],
        ['שחרור מהיר בירידה', 'Letting go of tension on the way down'],
      ],
      alt: ['dumbbell-lateral-raise', 'machine-lateral-raise', 'cable-lateral-raise'],
    }),
  ex('reverse-pec-deck', 'rear_delt', 'פרפר הפוך במכונה', 'Reverse pec deck',
    ['כתף אחורית', 'פרפר הפוך', 'כתף אחורית במכונה', 'rear delt machine', 'reverse fly', 'reverse machine fly', 'rear delt fly', 'rear delts'], {
      eq: ['machine'], p: ['rear_delts'], s: ['upper_back', 'traps'], stab: 5, load: 'total', inc: 2.5,
      cues: [
        ['לשבת עם חזה צמוד לכרית וידיות בגובה הכתפיים', 'Sit with the chest on the pad and the handles at shoulder height'],
        ['לפתוח את הזרועות לצדדים בקשת רחבה', 'Sweep the arms out in a wide arc'],
        ['לעצור כשהזרועות בקו הגוף ולחזור לאט', 'Stop when the arms are in line with the body and return slowly'],
      ],
      bad: [
        ['כיפוף מרפקים שהופך את התנועה לחתירה', 'Bending the elbows and turning it into a row'],
        ['הרמת כתפיים לאוזניים', 'Shrugging toward the ears'],
      ],
      alt: ['cable-rear-delt-fly', 'dumbbell-rear-delt-fly', 'face-pull', 'banded-pull-apart'],
    }),
  ex('cable-rear-delt-fly', 'rear_delt', 'כתף אחורית בכבלים', 'Cable rear-delt fly',
    ['כתף אחורית בפולי', 'כתף אחורית בכבל', 'פרפר הפוך בכבלים', 'cable rear delt', 'reverse cable crossover', 'reverse cable fly'], {
      eq: ['cable'], p: ['rear_delts'], s: ['upper_back', 'traps'], stab: 3, load: 'perSide', inc: 1.25,
      cues: [
        ['לכוון גלגלות בגובה הכתפיים ולהצליב את הכבלים', 'Set the pulleys at shoulder height and cross the cables'],
        ['לפתוח לצדדים ולאחור עם מרפקים כמעט ישרים', 'Open out and back with nearly straight elbows'],
        ['לשמור גו יציב וצלעות למטה', 'Keep the torso still and the ribs down'],
      ],
      bad: [
        ['הקשתת הגב כדי לפתוח רחוק יותר', 'Arching the back to open further'],
        ['משקל כבד מדי שמעביר את העבודה לשכמות', 'Going so heavy that the shoulder blades take over'],
      ],
      alt: ['reverse-pec-deck', 'dumbbell-rear-delt-fly', 'face-pull', 'banded-pull-apart'],
    }),
  ex('dumbbell-rear-delt-fly', 'rear_delt', 'כתף אחורית עם משקולות', 'Dumbbell rear-delt fly',
    ['כתף אחורית משקולות', 'פרפר הפוך עם משקולות', 'הרחקות בהטיה', 'bent over lateral raise', 'dumbbell reverse fly', 'db rear delt fly'], {
      eq: ['dumbbell', 'bench'], p: ['rear_delts'], s: ['upper_back', 'traps'], stab: 3, load: 'perSide', inc: 1,
      cues: [
        ['לשכב עם החזה על ספסל בשיפוע נמוך', 'Lie chest-down on a low incline bench'],
        ['להרים את המשקולות לצדדים בקשת רחבה', 'Raise the dumbbells out in a wide arc'],
        ['להתמקד בתנועת הזרוע ולא בכיווץ השכמות', 'Focus on moving the upper arms, not on squeezing the shoulder blades'],
      ],
      bad: [
        ['משיכת מרפקים לאחור כמו בחתירה', 'Pulling the elbows back as in a row'],
        ['תנופה בתחילת החזרה', 'Swinging to start the rep'],
      ],
      alt: ['reverse-pec-deck', 'cable-rear-delt-fly', 'banded-pull-apart', 'face-pull'],
    }),
  ex('face-pull', 'rear_delt', 'פייס פול', 'Face pull',
    ['משיכה לפנים', 'פייספול', 'facepull', 'face pulls', 'rope face pull'], {
      eq: ['cable'], p: ['rear_delts'], s: ['upper_back', 'traps'], stab: 3, load: 'total', inc: 2.5, compound: true,
      cues: [
        ['לכוון את הגלגלת בין גובה החזה לגובה העיניים ולאחוז בחבל', 'Set the pulley between chest and eye height and hold the rope'],
        ['למשוך אל הפנים עם מרפקים גבוהים ופתוחים', 'Pull toward the face with high, wide elbows'],
        ['לסיים כשהידיים לצידי הראש', 'Finish with the hands beside the head'],
      ],
      bad: [
        ['הישענות לאחור כדי להזיז משקל כבד', 'Leaning back to move heavy weight'],
        ['מרפקים צונחים לצד הגוף', 'Letting the elbows drop to the sides'],
      ],
      alt: ['cable-rear-delt-fly', 'reverse-pec-deck', 'banded-pull-apart', 'dumbbell-rear-delt-fly'],
    }),
  ex('banded-pull-apart', 'rear_delt', 'פתיחת גומייה לצדדים', 'Band pull-apart',
    ['מתיחת גומייה', 'כתף אחורית עם גומייה', 'פול אפארט', 'pull apart', 'band pull aparts'], {
      eq: ['band'], p: ['rear_delts'], s: ['upper_back', 'traps'], stab: 3, load: 'bodyweight', inc: 1,
      cues: [
        ['לאחוז בגומייה מול החזה בידיים כמעט ישרות', 'Hold the band in front of the chest with nearly straight arms'],
        ['לפתוח לצדדים עד שהגומייה מתקרבת לחזה', 'Open to the sides until the band nears the chest'],
        ['לחזור לאט בלי לאבד מתח', 'Return slowly without losing tension'],
      ],
      bad: [
        ['הקשתת הגב התחתון', 'Arching the lower back'],
        ['הרמת כתפיים לאוזניים', 'Shrugging toward the ears'],
      ],
      alt: ['dumbbell-rear-delt-fly', 'reverse-pec-deck', 'cable-rear-delt-fly', 'face-pull'],
    }),

  /* ---------------------------------------------------------- elbow flexion */
  ex('machine-curl', 'elbow_flexion', 'יד קדמית במכונה', 'Machine curl',
    ['יד קדמית', 'בייספס', 'כפיפת מרפקים', 'כפיפת מרפקים במכונה', 'biceps', 'biceps curl', 'bicep curl machine', 'machine biceps curl'], {
      eq: ['machine'], p: ['biceps'], s: ['forearms'], stab: 5, load: 'total', inc: 2.5,
      cues: [
        ['ליישר את המרפקים עם ציר המכונה', 'Line the elbows up with the machine’s pivot'],
        ['לשמור את הזרועות צמודות לכרית', 'Keep the upper arms on the pad'],
        ['לרדת לאט עד יישור כמעט מלא', 'Lower slowly to nearly straight elbows'],
      ],
      bad: [
        ['הרמת המרפקים מהכרית', 'Lifting the elbows off the pad'],
        ['קיצור החלק התחתון של התנועה', 'Skipping the bottom of the range'],
      ],
      alt: ['cable-curl', 'preacher-curl', 'dumbbell-curl', 'incline-dumbbell-curl'],
    }),
  ex('preacher-curl', 'elbow_flexion', 'יד קדמית בכיסא כומר', 'Preacher curl',
    ['כיסא כומר', 'פריצר', 'פריצר קרל', 'כפיפת מרפקים בכיסא כומר', 'preacher', 'scott curl', 'ez bar preacher curl'], {
      eq: ['barbell', 'bench'], p: ['biceps'], s: ['forearms'], st: ['elbow'], stab: 4, load: 'total', inc: 2.5,
      cues: [
        ['להצמיד את בית השחי לקצה הכרית', 'Tuck the armpits against the top of the pad'],
        ['להוריד לאט במיוחד בחלק התחתון', 'Lower slowly, especially near the bottom'],
        ['להשתמש במוט W אם שורש כף היד רגיש', 'Use an EZ bar if the wrists are sensitive'],
      ],
      bad: [
        ['צניחה מהירה ליישור מלא', 'Dropping quickly into full extension'],
        ['הרמת הישבן מהמושב כדי לעזור', 'Lifting off the seat to help'],
      ],
      alt: ['machine-curl', 'cable-curl', 'dumbbell-curl', 'barbell-curl'],
    }),
  ex('cable-curl', 'elbow_flexion', 'יד קדמית בכבל', 'Cable curl',
    ['יד קדמית בפולי', 'יד קדמית פולי תחתון', 'כפיפת מרפקים בכבל', 'כפיפת מרפקים בפולי', 'cable biceps curl', 'cable bicep curl'], {
      eq: ['cable'], p: ['biceps'], s: ['forearms'], stab: 3, load: 'total', inc: 2.5,
      cues: [
        ['לכוון את הגלגלת לנקודה הנמוכה ולעמוד קרוב', 'Set the pulley low and stand close to it'],
        ['לקבע מרפקים לצידי הגוף', 'Keep the elbows fixed at the sides'],
        ['לכופף עד הסוף ולהוריד בשליטה', 'Curl fully and lower under control'],
      ],
      bad: [
        ['הנפת הגו לאחור', 'Swinging the torso back'],
        ['דחיפת מרפקים קדימה מוקדם מדי', 'Letting the elbows drift forward early'],
      ],
      alt: ['machine-curl', 'bayesian-curl', 'dumbbell-curl', 'barbell-curl'],
    }),
  ex('bayesian-curl', 'elbow_flexion', 'יד קדמית בכבל מאחורי הגוף', 'Bayesian cable curl',
    ['בייסיאן', 'בייסיאן קרל', 'יד קדמית כבל מאחור', 'bayesian', 'behind the back cable curl'], {
      eq: ['cable'], p: ['biceps'], s: ['forearms'], stab: 3, load: 'total', inc: 1.25, uni: true,
      cues: [
        ['לעמוד עם הגב לכבל הנמוך ולפסוע קדימה', 'Face away from a low cable and step forward'],
        ['להתחיל כשהזרוע מאחורי קו הגוף', 'Start with the upper arm behind the torso'],
        ['לכופף את המרפק ולהשאיר את הזרוע כמעט קבועה', 'Curl while keeping the upper arm almost still'],
      ],
      bad: [
        ['הבאת המרפק קדימה כבר בתחילת התנועה', 'Swinging the elbow forward from the start'],
        ['גלגול הכתף קדימה במתיחה', 'Rolling the shoulder forward in the stretch'],
      ],
      alt: ['incline-dumbbell-curl', 'cable-curl', 'machine-curl', 'preacher-curl'],
    }),
  ex('dumbbell-curl', 'elbow_flexion', 'יד קדמית עם משקולות', 'Dumbbell curl',
    ['יד קדמית משקולות', 'כפיפת מרפקים עם משקולות', 'יד קדמית בסיבוב', 'db curl', 'dumbbell biceps curl', 'supinating curl'], {
      eq: ['dumbbell'], p: ['biceps'], s: ['forearms'], stab: 2, load: 'perSide', inc: 2,
      cues: [
        ['להתחיל מידיים ישרות לצידי הגוף', 'Start with straight arms at the sides'],
        ['לסובב את כף היד כלפי מעלה תוך כדי הכפיפה', 'Turn the palms up as you curl'],
        ['לשמור מרפקים קרובים לגוף', 'Keep the elbows close to the body'],
      ],
      bad: [
        ['נדנוד הגו', 'Rocking the torso'],
        ['הורדה מהירה ללא שליטה', 'Lowering without control'],
      ],
      alt: ['machine-curl', 'cable-curl', 'hammer-curl', 'band-curl'],
    }),
  ex('incline-dumbbell-curl', 'elbow_flexion', 'יד קדמית בשיפוע עם משקולות', 'Incline dumbbell curl',
    ['יד קדמית בשיפוע', 'יד קדמית על ספסל', 'כפיפת מרפקים בשיפוע', 'incline curl', 'incline db curl'], {
      eq: ['dumbbell', 'bench'], p: ['biceps'], s: ['forearms'], st: ['shoulder'], stab: 3, load: 'perSide', inc: 2,
      cues: [
        ['לכוון ספסל לכ-50–60 מעלות ולהישען לאחור', 'Set the bench to about 50–60° and lie back'],
        ['לתת לזרועות להיתלות ישר מטה', 'Let the arms hang straight down'],
        ['לכופף בלי להזיז את הזרוע קדימה', 'Curl without swinging the upper arms forward'],
      ],
      bad: [
        ['ספסל נמוך מדי שמעמיס על קדמת הכתף', 'Bench too low, straining the front of the shoulder'],
        ['עצירה לפני יישור כמעט מלא', 'Stopping before the elbows are nearly straight'],
      ],
      alt: ['bayesian-curl', 'dumbbell-curl', 'cable-curl', 'machine-curl'],
    }),
  ex('hammer-curl', 'elbow_flexion', 'פטישים', 'Hammer curl',
    ['פטיש', 'יד קדמית פטישים', 'כפיפת פטיש', 'האמר קרל', 'hammer', 'hammer curls', 'neutral grip curl'], {
      eq: ['dumbbell'], p: ['biceps', 'forearms'], stab: 2, load: 'perSide', inc: 2,
      cues: [
        ['לאחוז עם אגודלים כלפי מעלה לאורך כל התנועה', 'Keep the thumbs up throughout'],
        ['לקבע מרפקים לצידי הגוף', 'Keep the elbows fixed at the sides'],
        ['להוריד עד יישור ידיים', 'Lower until the arms are straight'],
      ],
      bad: [
        ['הנפה מהכתפיים', 'Swinging from the shoulders'],
        ['כיפוף שורש כף היד', 'Letting the wrists bend'],
      ],
      alt: ['dumbbell-curl', 'cable-curl', 'machine-curl', 'band-curl'],
    }),
  ex('barbell-curl', 'elbow_flexion', 'יד קדמית עם מוט', 'Barbell curl',
    ['יד קדמית מוט', 'יד קדמית מוט w', 'כפיפת מרפקים עם מוט', 'bb curl', 'ez bar curl', 'standing barbell curl'], {
      eq: ['barbell'], p: ['biceps'], s: ['forearms'], st: ['elbow', 'wrist'], stab: 2, load: 'total', inc: 2.5,
      cues: [
        ['לאחוז ברוחב הכתפיים, מוט ישר או W לפי הנוחות', 'Grip at shoulder width with a straight or EZ bar, whichever is comfortable'],
        ['לעמוד יציב עם בטן אסופה', 'Stand tall with a braced trunk'],
        ['להרים בלי להזיז את המרפקים ולהוריד לאט', 'Curl with still elbows and lower slowly'],
      ],
      bad: [
        ['הנפת המוט מהאגן', 'Swinging the bar with the hips'],
        ['חצאי חזרות למטה', 'Cutting reps short at the bottom'],
      ],
      alt: ['dumbbell-curl', 'cable-curl', 'machine-curl', 'preacher-curl'],
    }),
  ex('band-curl', 'elbow_flexion', 'יד קדמית עם גומייה', 'Band curl',
    ['כפיפת מרפקים עם גומייה', 'יד קדמית גומיה', 'banded curl', 'resistance band curl'], {
      eq: ['band'], p: ['biceps'], s: ['forearms'], stab: 2, load: 'bodyweight', inc: 1,
      cues: [
        ['לעמוד על הגומייה ולאחוז בקצוות עם כפות ידיים קדימה', 'Stand on the band and hold the ends with palms forward'],
        ['לכופף עם מרפקים צמודים לגוף', 'Curl with the elbows close to the body'],
        ['לרדת לאט נגד המתח', 'Lower slowly against the tension'],
      ],
      bad: [
        ['גומייה רפויה בתחילת התנועה', 'Starting with a slack band'],
        ['הנפת הגו', 'Swinging the torso'],
      ],
      alt: ['dumbbell-curl', 'machine-curl', 'cable-curl', 'hammer-curl'],
    }),

  /* -------------------------------------------------------- elbow extension */
  ex('triceps-pushdown', 'elbow_extension', 'פשיטת מרפקים בפולי', 'Triceps pushdown',
    ['יד אחורית', 'טרייספס', 'פשיטת מרפקים', 'יד אחורית בפולי', 'יד אחורית בכבל', 'יד אחורית עם חבל', 'pushdown', 'triceps', 'tricep pushdown', 'rope pushdown', 'cable pushdown'], {
      eq: ['cable'], p: ['triceps'], stab: 4, load: 'total', inc: 2.5,
      cues: [
        ['לקבע מרפקים לצידי הגוף, גו נוטה מעט קדימה', 'Fix the elbows at the sides with a slight forward lean'],
        ['ליישר מרפקים עד הסוף', 'Extend the elbows fully'],
        ['לעלות לאט עד מעט מעל 90 מעלות כפיפה', 'Return slowly to a little past 90° of elbow bend'],
      ],
      bad: [
        ['הפעלת הכתפיים ומשקל הגוף לדחיפה', 'Using the shoulders and body weight to push'],
        ['פתיחת מרפקים לצדדים', 'Letting the elbows flare out'],
      ],
      alt: ['machine-triceps-extension', 'overhead-cable-extension', 'dumbbell-overhead-extension', 'band-pushdown'],
    }),
  ex('overhead-cable-extension', 'elbow_extension', 'פשיטת מרפקים מעל הראש בכבל', 'Overhead cable extension',
    ['פשיטת מרפקים מעל הראש', 'יד אחורית מעל הראש', 'יד אחורית מעל הראש בכבל', 'overhead triceps extension', 'overhead extension', 'cable overhead extension', 'overhead rope extension'], {
      eq: ['cable'], p: ['triceps'], st: ['elbow', 'shoulder'], stab: 3, load: 'total', inc: 2.5,
      cues: [
        ['לעמוד עם הגב לכבל ולפסוע קדימה ליציבות', 'Face away from the cable in a split stance'],
        ['לשמור זרועות לצידי הראש ומרפקים פונים קדימה', 'Keep the upper arms beside the head, elbows pointing forward'],
        ['לכופף עד מתיחה נוחה מאחורי הראש ואז ליישר', 'Bend to a comfortable stretch behind the head, then extend'],
      ],
      bad: [
        ['הקשתת הגב התחתון', 'Arching the lower back'],
        ['הזזת הזרועות קדימה ואחורה בכל חזרה', 'Moving the upper arms back and forth on each rep'],
      ],
      alt: ['dumbbell-overhead-extension', 'triceps-pushdown', 'skull-crusher', 'machine-triceps-extension'],
    }),
  ex('machine-triceps-extension', 'elbow_extension', 'פשיטת מרפקים במכונה', 'Machine triceps extension',
    ['יד אחורית במכונה', 'מכונת יד אחורית', 'טרייספס במכונה', 'triceps machine', 'triceps extension machine', 'machine triceps'], {
      eq: ['machine'], p: ['triceps'], stab: 5, load: 'total', inc: 2.5,
      cues: [
        ['ליישר את המרפק עם ציר המכונה', 'Line the elbows up with the machine’s pivot'],
        ['להשאיר את הזרועות על הכרית', 'Keep the upper arms on the pad'],
        ['ליישר עד הסוף ולחזור לאט לכפיפה עמוקה', 'Extend fully and return slowly into deep flexion'],
      ],
      bad: [
        ['הרמת כתפיים בזמן הדחיפה', 'Shrugging while pushing'],
        ['הטחת המשקל בסוף היישור', 'Slamming into lockout'],
      ],
      alt: ['triceps-pushdown', 'overhead-cable-extension', 'dumbbell-overhead-extension', 'skull-crusher'],
    }),
  ex('skull-crusher', 'elbow_extension', 'פשיטת מרפקים בשכיבה', 'Skull crusher',
    ['סקאל קראשר', 'יד אחורית בשכיבה', 'צרפתי', 'לחיצה צרפתית', 'skullcrusher', 'skull crushers', 'lying triceps extension', 'french press'], {
      eq: ['barbell', 'bench'], p: ['triceps'], st: ['elbow'], stab: 3, load: 'total', inc: 2.5,
      cues: [
        ['להטות את הזרועות מעט לאחור, אל כיוון הראש', 'Angle the upper arms slightly back toward the head'],
        ['להוריד את המוט אל מאחורי קודקוד הראש', 'Lower the bar to just behind the top of the head'],
        ['ליישר מרפקים בלי להזיז את הזרועות', 'Extend the elbows without moving the upper arms'],
      ],
      bad: [
        ['פתיחת מרפקים רחבה', 'Letting the elbows flare wide'],
        ['ירידה מהירה לכיוון הפנים', 'Lowering fast toward the face'],
      ],
      alt: ['overhead-cable-extension', 'dumbbell-overhead-extension', 'triceps-pushdown', 'machine-triceps-extension'],
    }),
  ex('dumbbell-overhead-extension', 'elbow_extension', 'פשיטת מרפקים מעל הראש עם משקולת', 'Dumbbell overhead extension',
    ['יד אחורית עם משקולת', 'יד אחורית משקולת', 'יד אחורית מעל הראש עם משקולת', 'db overhead extension', 'dumbbell triceps extension'], {
      eq: ['dumbbell'], p: ['triceps'], st: ['elbow', 'shoulder'], stab: 2, load: 'total', inc: 2,
      cues: [
        ['להחזיק משקולת אחת בשתי ידיים מעל הראש', 'Hold one dumbbell overhead with both hands'],
        ['להוריד מאחורי הראש עד מתיחה נוחה', 'Lower behind the head to a comfortable stretch'],
        ['ליישר תוך שמירה על צלעות למטה', 'Extend while keeping the ribs down'],
      ],
      bad: [
        ['הקשתת הגב התחתון', 'Arching the lower back'],
        ['קיצור הטווח בחלק התחתון', 'Cutting the bottom range short'],
      ],
      alt: ['overhead-cable-extension', 'triceps-pushdown', 'machine-triceps-extension', 'band-pushdown'],
    }),
  ex('band-pushdown', 'elbow_extension', 'פשיטת מרפקים עם גומייה', 'Band pushdown',
    ['יד אחורית עם גומייה', 'יד אחורית גומיה', 'band triceps pushdown', 'banded pushdown', 'band triceps extension'], {
      eq: ['band'], p: ['triceps'], stab: 3, load: 'bodyweight', inc: 1,
      cues: [
        ['לקבע את הגומייה גבוה בעוגן יציב', 'Anchor the band high on something solid'],
        ['לשמור מרפקים צמודים לגוף', 'Keep the elbows at the sides'],
        ['ליישר עד הסוף, לעצור רגע ולחזור לאט', 'Extend fully, pause and return slowly'],
      ],
      bad: [
        ['דחיפה מהכתפיים', 'Pushing from the shoulders'],
        ['שחרור מהיר של הגומייה', 'Letting the band snap back'],
      ],
      alt: ['triceps-pushdown', 'dumbbell-overhead-extension', 'machine-triceps-extension'],
    }),

  /* ------------------------------------------------------------------ squat */
  ex('leg-press', 'squat', 'לחיצת רגליים', 'Leg press',
    ['לג פרס', 'מכונת לחיצת רגליים', 'לחיצת רגליים 45', 'legpress', 'leg press machine', '45 degree leg press'], {
      eq: ['plate_loaded'], p: ['quads'], s: ['glutes', 'adductors'], st: ['knee'], stab: 5, load: 'perSide', inc: 5, compound: true,
      cues: [
        ['להניח כפות רגליים ברוחב האגן עד הכתפיים, עקבים צמודים', 'Place the feet hip- to shoulder-width with the heels down'],
        ['לרדת עמוק כל עוד האגן נשאר על המשענת', 'Go as deep as possible while the pelvis stays on the pad'],
        ['לכוון ברכיים לכיוון כפות הרגליים', 'Track the knees in line with the feet'],
        ['קרסול מוגבל: להניח את כפות הרגליים גבוה יותר על המשטח', 'Limited ankles: place the feet higher on the platform'],
      ],
      bad: [
        ['גלגול האגן והגב התחתון בתחתית', 'Letting the pelvis and lower back roll up at the bottom'],
        ['חצאי חזרות עם עומס מופרז', 'Doing half reps with excessive load'],
        ['נעילת ברכיים בחבטה', 'Snapping the knees into lockout'],
      ],
      alt: ['hack-squat', 'smith-squat', 'goblet-squat', 'bulgarian-split-squat'],
    }),
  ex('hack-squat', 'squat', 'האק סקוואט', 'Hack squat',
    ['האק', 'סקוואט במכונה', 'מכונת האק', 'hack', 'hack squat machine', 'machine squat'], {
      eq: ['plate_loaded'], p: ['quads'], s: ['glutes', 'adductors'], st: ['knee', 'ankle'], stab: 5, load: 'perSide', inc: 2.5, compound: true,
      cues: [
        ['להצמיד גב ואגן למשענת לאורך כל התנועה', 'Keep the back and pelvis on the pad throughout'],
        ['לרדת עמוק ובשליטה עם עקבים צמודים', 'Descend deep and controlled with the heels down'],
        ['קרסול מוגבל: כפות רגליים גבוה יותר או הגבהה לעקבים', 'Limited ankles: feet higher on the platform or heels elevated'],
      ],
      bad: [
        ['קריסת ברכיים פנימה', 'Letting the knees cave in'],
        ['ניתוק עקבים מהמשטח', 'Letting the heels lift'],
      ],
      alt: ['leg-press', 'smith-squat', 'back-squat', 'goblet-squat'],
    }),
  ex('back-squat', 'squat', 'סקוואט עם מוט', 'Back squat',
    ['סקוואט', 'סקווט', 'סקוואט אחורי', 'סקוואט מוט', 'כריעה עם מוט', 'squat', 'barbell squat', 'high bar squat'], {
      eq: ['barbell'], p: ['quads', 'glutes'], s: ['adductors', 'lower_back'], st: ['knee', 'ankle', 'hip', 'lower_back'], stab: 1, load: 'total', inc: 2.5, compound: true,
      cues: [
        ['להניח את המוט על הגב העליון ולנשום לבטן לפני הירידה', 'Set the bar on the upper back and brace before descending'],
        ['לרדת כשהברכיים בכיוון כפות הרגליים', 'Descend with the knees tracking over the feet'],
        ['לשמור לחץ על כל כף הרגל', 'Keep pressure across the whole foot'],
        ['קרסול מוגבל: נעלי הרמה או הגבהת עקבים', 'Limited ankles: lifting shoes or raised heels'],
      ],
      bad: [
        ['קריסת ברכיים פנימה בעלייה', 'Knees caving in on the way up'],
        ['האגן עולה מהר מהחזה', 'Hips rising faster than the chest'],
        ['עיגול הגב התחתון בתחתית', 'Rounding the lower back at the bottom'],
      ],
      alt: ['hack-squat', 'leg-press', 'smith-squat', 'goblet-squat'],
    }),
  ex('goblet-squat', 'squat', 'גובלט סקוואט', 'Goblet squat',
    ['גובלט', 'סקוואט גביע', 'סקוואט עם משקולת', 'goblet', 'dumbbell squat'], {
      eq: ['dumbbell'], p: ['quads', 'glutes'], s: ['adductors', 'upper_back'], st: ['knee', 'ankle'], stab: 2, load: 'total', inc: 2, compound: true,
      cues: [
        ['להחזיק את המשקולת אנכית וצמודה לחזה', 'Hold the dumbbell vertically against the chest'],
        ['לרדת בין הרגליים עם גו זקוף יחסית', 'Sit down between the legs with a fairly upright torso'],
        ['קרסול מוגבל: להגביה עקבים על צלחות', 'Limited ankles: elevate the heels on plates'],
      ],
      bad: [
        ['התרחקות המשקולת מהגוף', 'Letting the dumbbell drift away from the body'],
        ['עקבים שמתרוממים', 'Heels lifting off the floor'],
      ],
      alt: ['leg-press', 'back-squat', 'bodyweight-squat', 'bulgarian-split-squat'],
    }),
  ex('smith-squat', 'squat', 'סקוואט בסמית׳', 'Smith machine squat',
    ['סקוואט סמית', 'סקווט בסמית', 'smith squat', 'squat smith'], {
      eq: ['smith'], p: ['quads', 'glutes'], s: ['adductors'], st: ['knee', 'hip'], stab: 4, load: 'total', inc: 2.5, compound: true,
      cues: [
        ['להניח כפות רגליים מעט לפני המוט; זה גם מקטין את דרישת הגמישות בקרסול', 'Set the feet slightly in front of the bar, which also reduces the ankle range needed'],
        ['להגדיר מעצורי בטיחות לפני העמסה', 'Set the safety stops before loading'],
        ['לרדת בשליטה לעומק שבו הגב נשאר יציב', 'Descend under control to a depth where the back stays stable'],
      ],
      bad: [
        ['רגליים רחוק מדי קדימה עד החלקה', 'Placing the feet so far forward that they slip'],
        ['שחרור הבטן בתחתית', 'Losing the brace at the bottom'],
      ],
      alt: ['hack-squat', 'leg-press', 'back-squat', 'belt-squat'],
    }),
  ex('belt-squat', 'squat', 'סקוואט חגורה', 'Belt squat',
    ['בלט סקוואט', 'סקוואט עם חגורה', 'beltsquat', 'belt squat machine'], {
      eq: ['plate_loaded'], p: ['quads', 'glutes'], s: ['adductors'], st: ['knee', 'ankle'], stab: 4, load: 'total', inc: 5, compound: true,
      cues: [
        ['למקם את החגורה על האגן ולא על המותן', 'Place the belt on the hips, not the waist'],
        ['לרדת ישר מטה עם ידיים קלות על המעקה', 'Descend straight down with a light hold on the handles'],
        ['קרסול מוגבל: הגבהת עקבים או עמידה רחבה יותר', 'Limited ankles: raise the heels or use a wider stance'],
      ],
      bad: [
        ['משיכת הגוף עם הידיים', 'Pulling the body up with the arms'],
        ['עצירה הרבה לפני העומק הזמין', 'Stopping well short of available depth'],
      ],
      alt: ['leg-press', 'hack-squat', 'smith-squat', 'goblet-squat'],
    }),
  ex('bodyweight-squat', 'squat', 'סקוואט במשקל גוף', 'Bodyweight squat',
    ['כריעות', 'סקוואט בלי משקל', 'סקוואט משקל גוף', 'air squat', 'bodyweight squats'], {
      eq: ['bodyweight'], p: ['quads', 'glutes'], s: ['adductors'], st: ['knee', 'ankle'], stab: 2, load: 'bodyweight', inc: 2.5, compound: true,
      cues: [
        ['לעמוד ברוחב כתפיים ולשלוח ידיים קדימה לאיזון', 'Stand shoulder-width and reach forward for balance'],
        ['לרדת לאט 2–3 שניות ולעצור רגע למטה', 'Lower for 2–3 seconds and pause at the bottom'],
        ['להקשות בעזרת גומייה או תיק גב עם משקל', 'Make it harder with a band or a loaded backpack'],
        ['קרסול מוגבל: לשבת אל כיסא או להגביה עקבים', 'Limited ankles: squat to a chair or raise the heels'],
      ],
      bad: [
        ['קריסת ברכיים פנימה', 'Letting the knees cave in'],
        ['ירידה מהירה בלי שליטה', 'Dropping without control'],
      ],
      alt: ['goblet-squat', 'leg-press', 'reverse-lunge'],
    }),

  /* ------------------------------------------------------------------ lunge */
  ex('bulgarian-split-squat', 'lunge', 'סקוואט בולגרי', 'Bulgarian split squat',
    ['בולגרי', 'בולגרית', 'מכרע בולגרי', 'bulgarian', 'bss', 'rear foot elevated split squat'], {
      eq: ['dumbbell', 'bench'], p: ['quads', 'glutes'], s: ['adductors', 'hamstrings'], st: ['knee', 'hip'], stab: 1, load: 'perSide', inc: 2, compound: true, uni: true,
      cues: [
        ['להניח את הרגל האחורית על ספסל נמוך ולהעמיס על הקדמית', 'Rest the back foot on a low bench and load the front leg'],
        ['לרדת ישר מטה עד עומק נוח', 'Drop straight down to a comfortable depth'],
        ['פסיעה ארוכה והטיית גו מדגישות ישבן ומקלות על הקרסול; פסיעה קצרה מדגישה ארבע־ראשי', 'A longer stride and forward lean bias the glutes and ease the ankle; a shorter stride biases the quads'],
      ],
      bad: [
        ['דחיפה מהרגל האחורית', 'Pushing off the back leg'],
        ['עמידה על קו אחד שפוגעת באיזון', 'Standing on a tightrope line and losing balance'],
      ],
      alt: ['reverse-lunge', 'step-up', 'leg-press', 'goblet-squat'],
    }),
  ex('reverse-lunge', 'lunge', 'מכרע לאחור', 'Reverse lunge',
    ['מכרעים', 'לאנגים', 'לאנג אחורי', 'מכרע אחורי', 'מכרע', 'lunge', 'lunges', 'reverse lunges', 'backward lunge'], {
      eq: ['bodyweight'], p: ['quads', 'glutes'], s: ['adductors', 'hamstrings'], st: ['knee'], stab: 1, load: 'bodyweight', inc: 2, compound: true, uni: true,
      cues: [
        ['לפסוע לאחור ולהשאיר את רוב המשקל על הרגל הקדמית', 'Step back and keep most of the weight on the front leg'],
        ['להוריד את הברך האחורית כמעט עד הרצפה', 'Lower the back knee almost to the floor'],
        ['לדחוף מכל כף הרגל הקדמית בחזרה לעמידה', 'Push through the whole front foot to stand'],
        ['אפשר להוסיף משקולות יד ולרשום את המשקל הנוסף הכולל', 'Dumbbells can be added; log the total added weight'],
      ],
      bad: [
        ['הברך הקדמית קורסת פנימה', 'Front knee caving in'],
        ['ניתור מהרגל האחורית', 'Springing off the back foot'],
      ],
      alt: ['bulgarian-split-squat', 'step-up', 'bodyweight-squat', 'leg-press'],
    }),
  ex('step-up', 'lunge', 'עלייה על ספסל', 'Step-up',
    ['סטפ אפ', 'עליות על ספסל', 'עליות מדרגה', 'stepup', 'step ups', 'box step up'], {
      eq: ['dumbbell', 'bench'], p: ['quads', 'glutes'], s: ['adductors', 'hamstrings'], st: ['knee'], stab: 1, load: 'perSide', inc: 2, compound: true, uni: true,
      cues: [
        ['לבחור גובה שבו כל כף הרגל על הספסל והאגן נשאר מאוזן', 'Choose a height that allows the whole foot on the bench and a level pelvis'],
        ['להטות את הגו מעט קדימה ולעלות מהרגל העליונה', 'Lean slightly forward and drive with the top leg'],
        ['לרדת לאט עם אותה רגל', 'Lower slowly with the same leg'],
      ],
      bad: [
        ['קפיצה מהרגל התחתונה', 'Bouncing off the bottom leg'],
        ['משטח לא יציב או גבוה מדי', 'Using an unstable or too-high surface'],
      ],
      alt: ['reverse-lunge', 'bulgarian-split-squat', 'leg-press'],
    }),

  /* --------------------------------------------------------- knee extension */
  ex('leg-extension', 'knee_extension', 'פשיטת ברכיים במכונה', 'Leg extension',
    ['פשיטת ברכיים', 'פשיטת ברך', 'ארבע ראשי במכונה', 'לג אקסטנשן', 'leg extensions', 'quad extension', 'knee extension'], {
      eq: ['machine'], p: ['quads'], st: ['knee'], stab: 5, load: 'total', inc: 5,
      cues: [
        ['ליישר את הברך עם ציר המכונה', 'Line the knees up with the machine’s pivot'],
        ['לאחוז בידיות ולהשאיר את האגן על המושב', 'Hold the handles and keep the hips on the seat'],
        ['ליישר ברכיים עד הסוף ולהוריד לאט לכפיפה עמוקה', 'Extend fully and lower slowly into deep flexion'],
        ['מתאים גם כשתנועת הקרסול מוגבלת', 'Works well when ankle motion is limited'],
      ],
      bad: [
        ['בעיטה מהירה במקום תנועה מבוקרת', 'Kicking the weight up instead of controlling it'],
        ['ירידה חלקית בלבד', 'Lowering only part of the way'],
      ],
      alt: ['reverse-nordic', 'leg-press', 'hack-squat', 'goblet-squat'],
    }),
  ex('reverse-nordic', 'knee_extension', 'נורדי הפוך', 'Reverse nordic curl',
    ['נורדיק הפוך', 'פשיטת ברכיים בכריעה', 'reverse nordic', 'kneeling quad extension'], {
      eq: ['bodyweight'], p: ['quads'], st: ['knee'], stab: 2, load: 'bodyweight', inc: 2.5,
      cues: [
        ['לכרוע על משטח רך וליצור קו ישר מהברכיים לכתפיים', 'Kneel on a soft surface with a straight line from knees to shoulders'],
        ['להישען לאחור לאט עד הטווח הנשלט', 'Lean back slowly as far as you can control'],
        ['לחזור בעזרת קדמת הירך; גומייה מלפנים יכולה להקל', 'Return using the quads; a band in front can assist'],
      ],
      bad: [
        ['כיפוף באגן במקום בברכיים', 'Folding at the hips instead of the knees'],
        ['הגדלת טווח מהירה מדי בשבועות הראשונים', 'Increasing range too quickly in the first weeks'],
      ],
      alt: ['leg-extension', 'bodyweight-squat', 'goblet-squat'],
    }),

  /* ----------------------------------------------------------- knee flexion */
  ex('lying-leg-curl', 'knee_flexion', 'כפיפת ברכיים בשכיבה', 'Lying leg curl',
    ['כפיפת ברכיים', 'כפיפת ברך', 'ירך אחורית', 'ירך אחורית בשכיבה', 'המסטרינג במכונה', 'leg curl', 'leg curls', 'lying hamstring curl', 'hamstring curl'], {
      eq: ['machine'], p: ['hamstrings'], stab: 5, load: 'total', inc: 5,
      cues: [
        ['למקם את הברכיים מעט מעבר לקצה הכרית, מול הציר', 'Place the knees just past the pad edge, level with the pivot'],
        ['להצמיד את האגן לספסל', 'Press the hips into the bench'],
        ['לכופף עד הסוף ולהוריד לאט עד יישור כמעט מלא', 'Curl fully and lower slowly to nearly straight knees'],
      ],
      bad: [
        ['הרמת האגן והקשתת הגב', 'Lifting the hips and arching the back'],
        ['הפלת המשקל בירידה', 'Dropping the weight on the way down'],
      ],
      alt: ['seated-leg-curl', 'nordic-curl', 'sliding-leg-curl', 'romanian-deadlift'],
    }),
  ex('seated-leg-curl', 'knee_flexion', 'כפיפת ברכיים בישיבה', 'Seated leg curl',
    ['ירך אחורית בישיבה', 'כפיפת ברך בישיבה', 'sitting leg curl', 'seated hamstring curl', 'seated leg curls'], {
      eq: ['machine'], p: ['hamstrings'], stab: 5, load: 'total', inc: 5,
      cues: [
        ['להדק את כרית הירך כך שהירכיים לא מתרוממות', 'Tighten the thigh pad so the thighs stay down'],
        ['לשבת עם גב צמוד או בהטיה קלה קדימה מהאגן', 'Sit against the pad or lean slightly forward from the hips'],
        ['לכופף עד הסוף ולחזור לאט עד מתיחה', 'Curl fully and return slowly to a stretch'],
      ],
      bad: [
        ['כרית ירך רפויה', 'Leaving the thigh pad loose'],
        ['קיצור הטווח ליד היישור', 'Cutting the range short near extension'],
      ],
      alt: ['lying-leg-curl', 'nordic-curl', 'sliding-leg-curl', 'romanian-deadlift'],
    }),
  ex('nordic-curl', 'knee_flexion', 'נורדיק', 'Nordic hamstring curl',
    ['נורדי', 'נורדיק קרל', 'כפיפה נורדית', 'nordic', 'nordics', 'nordic hamstring'], {
      eq: ['bodyweight'], p: ['hamstrings'], st: ['knee'], stab: 2, load: 'bodyweight', inc: 2.5,
      cues: [
        ['לכרוע על משטח רך כשהקרסוליים מקובעים היטב', 'Kneel on a soft surface with the ankles firmly anchored'],
        ['לרדת קדימה לאט בקו ישר מהברך לכתף', 'Lower forward slowly in a straight line from knee to shoulder'],
        ['לבלום עם הידיים ולדחוף קלות חזרה', 'Catch with the hands and push off lightly to return'],
        ['להתחיל במעט חזרות ולהוסיף בהדרגה', 'Start with few reps and build up gradually'],
      ],
      bad: [
        ['כיפוף מוקדם באגן', 'Bending at the hips early'],
        ['נפילה חופשית במקום בלימה', 'Falling instead of resisting the descent'],
      ],
      alt: ['sliding-leg-curl', 'lying-leg-curl', 'seated-leg-curl', 'romanian-deadlift'],
    }),
  ex('sliding-leg-curl', 'knee_flexion', 'כפיפת ברכיים בהחלקה', 'Sliding leg curl',
    ['ירך אחורית בהחלקה', 'כפיפת ברכיים עם מגבת', 'slider leg curl', 'towel leg curl', 'floor hamstring curl'], {
      eq: ['bodyweight'], p: ['hamstrings'], s: ['glutes'], stab: 3, load: 'bodyweight', inc: 2.5,
      cues: [
        ['לשכב על הגב עם עקבים על מגבת או גרביים על רצפה חלקה', 'Lie on the back with the heels on a towel or socks on a smooth floor'],
        ['להרים אגן ולהחליק את העקבים רחוק לאט', 'Lift the hips and slowly slide the heels away'],
        ['למשוך את העקבים חזרה עם אגן גבוה; אם קשה, לבצע רק את ההחלקה החוצה', 'Pull the heels back with the hips high; if too hard, do only the outward slide'],
      ],
      bad: [
        ['אגן שצונח באמצע התנועה', 'Letting the hips drop mid-rep'],
        ['הקשתת הגב התחתון', 'Arching the lower back'],
      ],
      alt: ['nordic-curl', 'lying-leg-curl', 'seated-leg-curl', 'glute-bridge'],
    }),

  /* ------------------------------------------------------------------ hinge */
  ex('romanian-deadlift', 'hinge', 'דדליפט רומני', 'Romanian deadlift',
    ['רומני', 'דדליפט רומני מוט', 'דדליפט רגליים ישרות', 'rdl', 'romanian', 'barbell rdl', 'stiff leg deadlift'], {
      eq: ['barbell'], p: ['hamstrings', 'glutes'], s: ['lower_back', 'adductors', 'forearms'], st: ['lower_back', 'hip'], stab: 1, load: 'total', inc: 2.5, compound: true,
      cues: [
        ['לשלוח את האגן לאחור עם ברכיים כפופות קלות', 'Push the hips back with softly bent knees'],
        ['להחזיק את המוט קרוב לירכיים ולשוקיים', 'Keep the bar close to the thighs and shins'],
        ['לרדת עד מתיחה בירך האחורית בלי לעגל את הגב', 'Lower until the hamstrings stretch without rounding the back'],
        ['לעלות על ידי דחיפת האגן קדימה', 'Stand by driving the hips forward'],
      ],
      bad: [
        ['הפיכת התנועה לסקוואט', 'Turning it into a squat'],
        ['עיגול הגב כדי להגיע לרצפה', 'Rounding the back to reach the floor'],
        ['הישענות לאחור בסיום', 'Leaning back at the top'],
      ],
      alt: ['dumbbell-romanian-deadlift', 'cable-pull-through', 'trap-bar-deadlift', 'lying-leg-curl'],
    }),
  ex('dumbbell-romanian-deadlift', 'hinge', 'דדליפט רומני עם משקולות', 'Dumbbell Romanian deadlift',
    ['רומני עם משקולות', 'דדליפט עם משקולות', 'רומני משקולות', 'db rdl', 'dumbbell rdl', 'dumbbell deadlift'], {
      eq: ['dumbbell'], p: ['hamstrings', 'glutes'], s: ['lower_back', 'adductors', 'forearms'], st: ['lower_back', 'hip'], stab: 2, load: 'perSide', inc: 2, compound: true,
      cues: [
        ['להחזיק את המשקולות לפני הירכיים או לצידן, קרוב לגוף', 'Hold the dumbbells in front of or beside the thighs, close to the body'],
        ['להזיז את האגן לאחור ולשמור גב ישר', 'Move the hips back and keep the back flat'],
        ['לעצור כשהאגן מפסיק לנוע לאחור', 'Stop when the hips can no longer travel back'],
      ],
      bad: [
        ['התרחקות המשקולות מהגוף', 'Letting the dumbbells drift forward'],
        ['כיפוף ברכיים גובר ככל שיורדים', 'Bending the knees more and more on the way down'],
      ],
      alt: ['romanian-deadlift', 'cable-pull-through', 'band-romanian-deadlift', 'kettlebell-swing'],
    }),
  ex('conventional-deadlift', 'hinge', 'דדליפט', 'Conventional deadlift',
    ['דד ליפט', 'דדליפט קלאסי', 'דדליפט רגיל', 'הרמת מתה', 'deadlift', 'deadlifts', 'barbell deadlift'], {
      eq: ['barbell'], p: ['glutes', 'hamstrings'], s: ['lower_back', 'quads', 'traps', 'upper_back', 'forearms', 'adductors'], st: ['lower_back', 'hip'], stab: 1, load: 'total', inc: 2.5, compound: true,
      cues: [
        ['להתחיל כשהמוט מעל אמצע כף הרגל', 'Start with the bar over the middle of the foot'],
        ['למתוח את המוט ולכווץ בטן וגב לפני ההרמה', 'Take the slack out and brace before lifting'],
        ['לדחוף את הרצפה ולהשאיר את המוט צמוד לגוף', 'Push the floor away and keep the bar against the body'],
        ['לסיים בעמידה זקופה ולהוריד בשליטה', 'Finish standing tall and lower under control'],
      ],
      bad: [
        ['עיגול הגב התחתון בניתוק מהרצפה', 'Rounding the lower back off the floor'],
        ['אגן שעולה ראשון והופך את ההרמה למשיכת גב', 'Hips shooting up first, leaving the back to finish'],
        ['משיכה חדה עם מרפקים כפופים', 'Jerking the bar with bent elbows'],
      ],
      alt: ['trap-bar-deadlift', 'romanian-deadlift', 'dumbbell-romanian-deadlift', 'hip-thrust'],
    }),
  ex('trap-bar-deadlift', 'hinge', 'דדליפט טראפ בר', 'Trap-bar deadlift',
    ['טראפ בר', 'דדליפט במוט משושה', 'מוט משושה', 'trap bar', 'hex bar deadlift', 'hex bar'], {
      eq: ['barbell'], p: ['glutes', 'quads'], s: ['hamstrings', 'lower_back', 'traps', 'forearms', 'adductors'], st: ['lower_back', 'hip', 'knee'], stab: 2, load: 'total', inc: 2.5, compound: true,
      cues: [
        ['לעמוד במרכז המוט ולאחוז באמצע הידיות', 'Stand in the center and grip the middle of the handles'],
        ['להוריד אגן, להרים חזה ולכווץ בטן', 'Lower the hips, lift the chest and brace'],
        ['לדחוף את הרצפה עד עמידה מלאה', 'Push the floor away until standing tall'],
      ],
      bad: [
        ['משיכה לפני שהגוף מתוח', 'Pulling before the body is tight'],
        ['הפלת המוט בחזרה ללא שליטה', 'Dropping back down without control'],
      ],
      alt: ['conventional-deadlift', 'romanian-deadlift', 'dumbbell-romanian-deadlift', 'leg-press'],
    }),
  ex('cable-pull-through', 'hinge', 'פול ת׳רו בכבל', 'Cable pull-through',
    ['פול טרו', 'פול תרו', 'משיכת כבל בין הרגליים', 'pull through', 'cable pullthrough'], {
      eq: ['cable'], p: ['glutes'], s: ['hamstrings', 'adductors'], stab: 3, load: 'total', inc: 5, compound: true,
      cues: [
        ['לעמוד עם הגב לכבל נמוך והחבל בין הרגליים', 'Face away from a low cable with the rope between the legs'],
        ['לשלוח אגן לאחור עד מתיחה ואז לדחוף קדימה', 'Send the hips back to a stretch, then drive them forward'],
        ['לסיים בכיווץ ישבן ועמידה זקופה', 'Finish by squeezing the glutes and standing tall'],
      ],
      bad: [
        ['משיכה עם הידיים', 'Pulling with the arms'],
        ['הקשתת גב בסיום', 'Hyperextending the back at the top'],
      ],
      alt: ['dumbbell-romanian-deadlift', 'romanian-deadlift', 'band-romanian-deadlift', 'glute-drive-machine'],
    }),
  ex('kettlebell-swing', 'hinge', 'סווינג עם קטלבל', 'Kettlebell swing',
    ['סווינג', 'קטלבל', 'הנפת קטלבל', 'kb swing', 'kettlebell', 'kettlebell swings', 'swings'], {
      eq: ['kettlebell'], p: ['glutes', 'hamstrings'], s: ['lower_back', 'abs', 'forearms'], st: ['lower_back', 'hip'], stab: 1, load: 'total', inc: 4, compound: true,
      cues: [
        ['להניע מהאגן: כיפוף לאחור ואז יישור חד', 'Drive from the hips: hinge back, then extend sharply'],
        ['לתת לקטלבל לעלות מהתנופה, בלי הרמה עם הכתפיים', 'Let momentum float the bell instead of lifting with the shoulders'],
        ['לשמור גב ישר ובטן קשיחה', 'Keep a flat back and a firm trunk'],
      ],
      bad: [
        ['סקוואט במקום כיפוף מהאגן', 'Squatting instead of hinging'],
        ['המשך סט אחרי שהגב מתחיל להתעגל', 'Continuing the set once the back starts rounding'],
      ],
      alt: ['dumbbell-romanian-deadlift', 'cable-pull-through', 'romanian-deadlift', 'band-romanian-deadlift'],
    }),
  ex('band-romanian-deadlift', 'hinge', 'דדליפט רומני עם גומייה', 'Band Romanian deadlift',
    ['רומני עם גומייה', 'דדליפט עם גומייה', 'band rdl', 'band deadlift', 'banded rdl'], {
      eq: ['band'], p: ['hamstrings', 'glutes'], s: ['lower_back'], stab: 2, load: 'bodyweight', inc: 1, compound: true,
      cues: [
        ['לעמוד על הגומייה ולאחוז בה קצר מספיק לשמירת מתח', 'Stand on the band and grip it short enough to keep tension'],
        ['לשלוח אגן לאחור עם גב ישר', 'Send the hips back with a flat back'],
        ['לבצע לאט; אפשר להקשות בעמידה על רגל אחת', 'Move slowly; progress to one leg to make it harder'],
      ],
      bad: [
        ['עיגול הגב', 'Rounding the back'],
        ['גומייה רפויה בתחתית', 'Letting the band go slack at the bottom'],
      ],
      alt: ['dumbbell-romanian-deadlift', 'romanian-deadlift', 'cable-pull-through', 'glute-bridge'],
    }),

  /* ---------------------------------------------------------- hip extension */
  ex('hip-thrust', 'hip_extension', 'היפ ת׳ראסט', 'Barbell hip thrust',
    ['היפ טראסט', 'הרמת אגן עם מוט', 'hip thrusts', 'barbell glute thrust'], {
      eq: ['barbell', 'bench'], p: ['glutes'], s: ['hamstrings', 'adductors'], stab: 3, load: 'total', inc: 2.5, compound: true,
      cues: [
        ['להשעין את תחתית השכמות על הספסל ולרפד את המוט', 'Rest the bottom of the shoulder blades on the bench and pad the bar'],
        ['למקם כפות רגליים כך שהשוקיים אנכיות למעלה', 'Place the feet so the shins are vertical at the top'],
        ['להרים אגן עד קו ישר ולעצור רגע', 'Lift the hips to a straight line and pause'],
      ],
      bad: [
        ['הקשתת הגב התחתון במקום יישור האגן', 'Arching the lower back instead of extending the hips'],
        ['דחיפה מקצות האצבעות', 'Pushing through the toes'],
      ],
      alt: ['glute-drive-machine', 'glute-bridge', 'cable-pull-through', 'romanian-deadlift'],
    }),
  ex('glute-drive-machine', 'hip_extension', 'היפ ת׳ראסט במכונה', 'Glute drive machine',
    ['ישבן במכונה', 'מכונת ישבן', 'היפ טראסט במכונה', 'גלוט דרייב', 'glute drive', 'hip thrust machine', 'glute machine'], {
      eq: ['plate_loaded'], p: ['glutes'], s: ['hamstrings', 'adductors'], stab: 5, load: 'perSide', inc: 5, compound: true,
      cues: [
        ['למקם את החגורה או הכרית על קפל האגן', 'Set the belt or pad across the crease of the hips'],
        ['לדחוף מכל כף הרגל עד יישור האגן', 'Drive through the whole foot to full hip extension'],
        ['להוריד לאט עד מתיחה בישבן', 'Lower slowly until the glutes stretch'],
      ],
      bad: [
        ['הקשתת הגב בחלק העליון', 'Arching the back at the top'],
        ['קיצור הטווח התחתון', 'Cutting the bottom range short'],
      ],
      alt: ['hip-thrust', 'glute-bridge', 'cable-pull-through', 'leg-press'],
    }),
  ex('glute-bridge', 'hip_extension', 'גשר ישבן', 'Glute bridge',
    ['גשר', 'הרמת אגן', 'הרמות אגן', 'bridge', 'hip bridge', 'floor bridge', 'glute bridges'], {
      eq: ['bodyweight'], p: ['glutes'], s: ['hamstrings'], stab: 4, load: 'bodyweight', inc: 2.5, compound: true,
      cues: [
        ['לשכב על הגב עם עקבים קרובים לישבן', 'Lie on the back with the heels close to the hips'],
        ['להרים אגן ולכווץ ישבן שנייה-שתיים', 'Lift the hips and squeeze the glutes for one to two seconds'],
        ['להקשות ברגל אחת, בגומייה או במשקל על האגן', 'Progress with one leg, a band or a weight on the hips'],
      ],
      bad: [
        ['הרמה מהגב התחתון', 'Lifting with the lower back'],
        ['עקבים רחוקים מדי, שמעבירים עבודה לירך האחורית', 'Heels too far away, shifting work to the hamstrings'],
      ],
      alt: ['hip-thrust', 'glute-drive-machine', 'cable-pull-through', 'sliding-leg-curl'],
    }),

  /* ------------------------------------------------------------------ calves */
  ex('standing-calf-raise', 'calf_raise', 'תאומים בעמידה', 'Standing calf raise',
    ['תאומים', 'שוקיים', 'תאומים במכונה', 'עליות עקב', 'calves', 'calf raise', 'calf raises', 'standing calves'], {
      eq: ['machine'], p: ['calves'], st: ['ankle'], stab: 4, load: 'total', inc: 5,
      cues: [
        ['להניח את כריות כף הרגל על המדרגה עם ברכיים כמעט ישרות', 'Put the balls of the feet on the step with nearly straight knees'],
        ['לרדת לאט עד מתיחה ולעצור רגע', 'Lower slowly into a stretch and pause'],
        ['לעלות גבוה ככל האפשר', 'Rise as high as possible'],
        ['קרסול מוגבל: לעבוד רק בטווח ללא כאב', 'Limited ankles: work only through a pain-free range'],
      ],
      bad: [
        ['קפיצות מהירות בתחתית', 'Bouncing out of the bottom'],
        ['כיפוף ברכיים כדי לעזור', 'Bending the knees to help'],
      ],
      alt: ['leg-press-calf-raise', 'seated-calf-raise', 'single-leg-calf-raise'],
    }),
  ex('seated-calf-raise', 'calf_raise', 'תאומים בישיבה', 'Seated calf raise',
    ['סולאוס', 'תאומים ישיבה', 'seated calf', 'seated calves', 'soleus raise'], {
      eq: ['plate_loaded'], p: ['calves'], st: ['ankle'], stab: 5, load: 'total', inc: 2.5,
      cues: [
        ['למקם את הכרית מעל הברכיים וכריות כף הרגל על המדרגה', 'Set the pad just above the knees with the balls of the feet on the step'],
        ['לרדת למתיחה מלאה ולעלות בשליטה', 'Lower into a full stretch and rise under control'],
        ['ברך כפופה מדגישה את שריר הסוליה; לתאומים עצמם עדיפה ברך ישרה', 'A bent knee emphasizes the soleus; straight-knee work suits the gastrocnemius better'],
      ],
      bad: [
        ['חזרות קצרות ומהירות', 'Short, fast reps'],
        ['דחיפה עם הידיים על הכרית', 'Helping with the hands on the pad'],
      ],
      alt: ['standing-calf-raise', 'leg-press-calf-raise', 'single-leg-calf-raise'],
    }),
  ex('leg-press-calf-raise', 'calf_raise', 'תאומים בלחיצת רגליים', 'Leg-press calf raise',
    ['תאומים בלג פרס', 'תאומים על לחיצת רגליים', 'calf press', 'leg press calves', 'leg press calf press'], {
      eq: ['plate_loaded'], p: ['calves'], st: ['ankle'], stab: 5, load: 'perSide', inc: 5,
      cues: [
        ['להשאיר את מעצורי הבטיחות סגורים', 'Keep the safety stops engaged'],
        ['להניח כריות כף רגל על קצה המשטח, ברכיים כמעט ישרות', 'Place the balls of the feet on the platform edge with nearly straight knees'],
        ['לנוע רק מהקרסול בטווח מלא', 'Move only at the ankle through the full range'],
      ],
      bad: [
        ['כיפוף ויישור ברכיים', 'Bending and straightening the knees'],
        ['אחיזה רדודה מדי של כף הרגל על הקצה', 'Too little of the foot on the platform edge'],
      ],
      alt: ['standing-calf-raise', 'seated-calf-raise', 'single-leg-calf-raise'],
    }),
  ex('single-leg-calf-raise', 'calf_raise', 'תאומים על רגל אחת', 'Single-leg calf raise',
    ['תאומים רגל אחת', 'תאומים על מדרגה', 'תאומים במשקל גוף', 'one leg calf raise', 'single leg calf', 'bodyweight calf raise'], {
      eq: ['bodyweight'], p: ['calves'], st: ['ankle'], stab: 2, load: 'bodyweight', inc: 2, uni: true,
      cues: [
        ['לעמוד על מדרגה ולהיעזר ביד בקיר לאיזון', 'Stand on a step with one hand on a wall for balance'],
        ['לרדת מתחת לגובה המדרגה ולעצור רגע', 'Lower below step level and pause'],
        ['אפשר להחזיק משקולת ביד הפנויה', 'A dumbbell can be held in the free hand'],
      ],
      bad: [
        ['דחיפה עם היד התומכת', 'Pushing up with the supporting hand'],
        ['גלגול הקרסול החוצה בחלק העליון', 'Rolling onto the outer foot at the top'],
      ],
      alt: ['standing-calf-raise', 'leg-press-calf-raise', 'seated-calf-raise'],
    }),

  /* ----------------------------------------------------- hip add / abduction */
  ex('hip-adduction', 'hip_adduction', 'סגירת ירכיים במכונה', 'Hip adduction machine',
    ['סגירת ירכיים', 'מקרבים', 'מקרבי ירך', 'ירך פנימית', 'adductor', 'adductors', 'adduction', 'inner thigh machine'], {
      eq: ['machine'], p: ['adductors'], st: ['hip'], stab: 5, load: 'total', inc: 5,
      cues: [
        ['לכוון פתיחה התחלתית שנותנת מתיחה נוחה', 'Set a starting width that gives a comfortable stretch'],
        ['לשבת זקוף ולסגור בשליטה', 'Sit tall and close under control'],
        ['לחזור לאט עד לנקודת המתיחה', 'Return slowly to the stretched position'],
      ],
      bad: [
        ['פתיחה רחבה מדי כבר בסט הראשון', 'Starting too wide on the first set'],
        ['טריקת הכריות זו בזו', 'Slamming the pads together'],
      ],
      alt: ['copenhagen-plank', 'back-squat', 'leg-press'],
    }),
  ex('copenhagen-plank', 'hip_adduction', 'פלאנק קופנהגן', 'Copenhagen plank',
    ['קופנהגן', 'מקרבים במשקל גוף', 'copenhagen', 'copenhagen adduction'], {
      eq: ['bodyweight'], p: ['adductors'], s: ['obliques'], st: ['hip', 'knee', 'shoulder'], stab: 1, load: 'bodyweight', inc: 2.5, uni: true,
      cues: [
        ['להשעין את הברך העליונה על כיסא או ספסל בגרסה הקלה', 'Rest the top knee on a chair or bench for the easier version'],
        ['להרים אגן עד קו ישר', 'Lift the hips to a straight line'],
        ['לרשום שניות החזקה במקום חזרות', 'Log seconds held as reps'],
      ],
      bad: [
        ['התחלה עם תמיכה בקרסול לפני שהגרסה הקלה נשלטת', 'Starting with ankle support before the easier version is solid'],
        ['סיבוב האגן לאחור', 'Letting the hips rotate back'],
      ],
      alt: ['hip-adduction', 'side-plank', 'goblet-squat'],
    }),
  ex('hip-abduction', 'hip_abduction', 'פתיחת ירכיים במכונה', 'Hip abduction machine',
    ['פתיחת ירכיים', 'מרחיקים', 'מרחיקי ירך', 'ישבן צידי', 'abductor', 'abductors', 'abduction', 'outer thigh machine'], {
      eq: ['machine'], p: ['abductors'], s: ['glutes'], st: ['hip'], stab: 5, load: 'total', inc: 5,
      cues: [
        ['לשבת יציב ולדחוף עם הברכיים החוצה', 'Sit stable and push out with the knees'],
        ['לעצור רגע בפתיחה המלאה', 'Pause briefly at full opening'],
        ['לחזור לאט בלי לתת למשקל לנחות', 'Return slowly without letting the stack land'],
      ],
      bad: [
        ['תנופה מהגו', 'Rocking the torso for momentum'],
        ['טווח קצר עם משקל כבד מדי', 'Short range with too much weight'],
      ],
      alt: ['band-lateral-walk', 'side-plank', 'bulgarian-split-squat'],
    }),
  ex('band-lateral-walk', 'hip_abduction', 'הליכה צידית עם גומייה', 'Band lateral walk',
    ['הליכת סרטן', 'מרחיקים עם גומייה', 'ישבן צידי עם גומייה', 'monster walk', 'lateral band walk', 'crab walk'], {
      eq: ['band'], p: ['abductors'], s: ['glutes'], stab: 2, load: 'bodyweight', inc: 1,
      cues: [
        ['להניח גומייה מעל הברכיים, או מעל הקרסוליים לקושי גבוה יותר', 'Place the band above the knees, or above the ankles for more difficulty'],
        ['לכופף מעט ברכיים ולצעוד הצידה בצעדים קטנים', 'Bend the knees slightly and take small steps sideways'],
        ['לשמור מתח בגומייה כל הזמן ולבצע לשני הכיוונים', 'Keep tension on the band and work in both directions'],
      ],
      bad: [
        ['ברכיים שקורסות פנימה', 'Letting the knees cave in'],
        ['נדנוד הגו מצד לצד', 'Swaying the torso side to side'],
      ],
      alt: ['hip-abduction', 'side-plank', 'reverse-lunge'],
    }),

  /* ------------------------------------------------------------------ trunk */
  ex('cable-crunch', 'trunk_flexion', 'כפיפות בטן בכבל', 'Cable crunch',
    ['בטן בכבל', 'בטן בפולי', 'בטן כבל', 'קרנץ בכבל', 'rope crunch', 'kneeling cable crunch', 'cable crunches'], {
      eq: ['cable'], p: ['abs'], s: ['obliques'], stab: 3, load: 'total', inc: 5,
      cues: [
        ['לכרוע מול הפולי ולהחזיק את החבל ליד הראש', 'Kneel facing the pulley and hold the rope beside the head'],
        ['לעגל את הגב ולקרב צלעות לאגן', 'Curl the spine and bring the ribs toward the pelvis'],
        ['לשמור את האגן במקום ולחזור לאט למתיחה', 'Keep the hips still and return slowly to a stretch'],
      ],
      bad: [
        ['כיפוף מהאגן במקום מעמוד השדרה', 'Bending at the hips instead of the spine'],
        ['משיכת החבל עם הידיים', 'Pulling the rope with the arms'],
      ],
      alt: ['machine-crunch', 'crunch', 'hanging-leg-raise', 'plank'],
    }),
  ex('machine-crunch', 'trunk_flexion', 'כפיפות בטן במכונה', 'Machine crunch',
    ['בטן במכונה', 'מכונת בטן', 'ab machine', 'crunch machine', 'abdominal machine'], {
      eq: ['machine'], p: ['abs'], s: ['obliques'], stab: 5, load: 'total', inc: 5,
      cues: [
        ['לכוון את הציר לאזור אמצע הגו', 'Line the pivot up with the middle of the torso'],
        ['לנשוף ולקרב צלעות לאגן', 'Exhale and bring the ribs toward the pelvis'],
        ['לחזור לאט עד מתיחה קלה בבטן', 'Return slowly to a light abdominal stretch'],
      ],
      bad: [
        ['דחיפה עם הידיים או הרגליים', 'Pushing with the arms or legs'],
        ['תנועה מהירה בתנופה', 'Moving fast with momentum'],
      ],
      alt: ['cable-crunch', 'crunch', 'hanging-leg-raise', 'plank'],
    }),
  ex('crunch', 'trunk_flexion', 'כפיפות בטן', 'Crunch',
    ['בטן על הרצפה', 'כפיפת בטן', 'קרנץ', 'crunches', 'sit up', 'floor crunch'], {
      eq: ['bodyweight'], p: ['abs'], s: ['obliques'], stab: 4, load: 'bodyweight', inc: 2.5,
      cues: [
        ['לשכב עם ברכיים כפופות וידיים לצידי הראש', 'Lie with bent knees and the hands beside the head'],
        ['להרים שכמות תוך קירוב צלעות לאגן', 'Lift the shoulder blades by bringing the ribs toward the pelvis'],
        ['לרדת לאט; להקשות עם משקולת על החזה', 'Lower slowly; hold a weight on the chest to progress'],
      ],
      bad: [
        ['משיכת הצוואר עם הידיים', 'Pulling on the neck with the hands'],
        ['תנופה במקום כיווץ', 'Using momentum instead of the abs'],
      ],
      alt: ['cable-crunch', 'machine-crunch', 'hanging-leg-raise', 'plank'],
    }),
  ex('hanging-leg-raise', 'trunk_flexion', 'הרמות רגליים בתלייה', 'Hanging leg raise',
    ['הרמת רגליים', 'הרמות רגליים', 'בטן בתלייה', 'בטן על מתח', 'leg raise', 'leg raises', 'hanging knee raise'], {
      eq: ['pullup_bar', 'bodyweight'], p: ['abs'], s: ['obliques', 'forearms'], st: ['shoulder', 'hip'], stab: 2, load: 'bodyweight', inc: 1,
      cues: [
        ['להיתלות עם כתפיים פעילות', 'Hang with active shoulders'],
        ['להרים רגליים ולגלגל את האגן כלפי הצלעות', 'Raise the legs and curl the pelvis toward the ribs'],
        ['להתחיל בברכיים כפופות ולהתקדם לרגליים ישרות', 'Start with bent knees and progress to straight legs'],
      ],
      bad: [
        ['נדנוד הגוף', 'Swinging the body'],
        ['הרמת ירכיים בלי גלגול האגן', 'Lifting the thighs without curling the pelvis'],
      ],
      alt: ['cable-crunch', 'machine-crunch', 'crunch', 'plank'],
    }),
  ex('plank', 'trunk_flexion', 'פלאנק', 'Plank',
    ['פלנק', 'בטן סטטית', 'front plank', 'forearm plank', 'planks'], {
      eq: ['bodyweight'], p: ['abs'], s: ['obliques'], stab: 3, load: 'bodyweight', inc: 2.5,
      cues: [
        ['להישען על האמות עם מרפקים מתחת לכתפיים', 'Support on the forearms with elbows under the shoulders'],
        ['לכווץ ישבן ובטן ולקרב צלעות לאגן', 'Squeeze the glutes and abs and draw the ribs toward the pelvis'],
        ['לרשום שניות החזקה במקום חזרות', 'Log seconds held as reps'],
      ],
      bad: [
        ['אגן צונח וגב תחתון נקשת', 'Hips sagging and the lower back arching'],
        ['עצירת נשימה לאורך ההחזקה', 'Holding the breath throughout'],
      ],
      alt: ['crunch', 'cable-crunch', 'machine-crunch', 'side-plank'],
    }),
  ex('pallof-press', 'trunk_rotation', 'לחיצת פאלוף', 'Pallof press',
    ['פאלוף', 'פלוף', 'אנטי רוטציה', 'pallof', 'anti rotation press'], {
      eq: ['cable'], p: ['obliques'], s: ['abs'], stab: 3, load: 'total', inc: 2.5, uni: true,
      cues: [
        ['לעמוד בצד לכבל כשהידית בגובה החזה', 'Stand side-on to the cable with the handle at chest height'],
        ['ללחוץ ישר קדימה ולהחזיק 1–2 שניות בלי להסתובב', 'Press straight out and hold 1–2 seconds without rotating'],
        ['לשמור אגן וכתפיים פונים קדימה', 'Keep the hips and shoulders facing forward'],
      ],
      bad: [
        ['לתת לכבל לסובב את הגו', 'Letting the cable turn the torso'],
        ['הישענות הרחק מהכבל', 'Leaning away from the cable'],
      ],
      alt: ['side-plank', 'plank', 'cable-crunch'],
    }),
  ex('side-plank', 'trunk_rotation', 'פלאנק צידי', 'Side plank',
    ['פלנק צידי', 'פלאנק צד', 'אלכסונים', 'side planks', 'lateral plank'], {
      eq: ['bodyweight'], p: ['obliques'], s: ['abs', 'abductors'], st: ['shoulder'], stab: 2, load: 'bodyweight', inc: 2.5, uni: true,
      cues: [
        ['להניח מרפק מתחת לכתף וליצור קו ישר', 'Set the elbow under the shoulder and form a straight line'],
        ['לדחוף את האגן למעלה ולנשום רגיל', 'Push the hips up and breathe normally'],
        ['להקל עם ברכיים על הרצפה; לרשום שניות כחזרות', 'Knees on the floor makes it easier; log seconds as reps'],
      ],
      bad: [
        ['אגן שצונח לרצפה', 'Letting the hips drop'],
        ['שקיעה לתוך הכתף התומכת', 'Sinking into the supporting shoulder'],
      ],
      alt: ['pallof-press', 'plank', 'copenhagen-plank'],
    }),
  ex('back-extension', 'trunk_extension', 'פשיטת גו בספסל רומי', 'Back extension',
    ['גב תחתון', 'ספסל רומי', 'פשיטת גב', 'זוקפי גו', 'hyperextension', 'back extensions', 'lower back', '45 degree back extension', 'roman chair'], {
      eq: ['machine'], p: ['lower_back', 'glutes'], s: ['hamstrings'], st: ['lower_back'], stab: 4, load: 'bodyweight', inc: 2.5, compound: true,
      cues: [
        ['לכוון את הכרית מתחת לקו האגן', 'Set the pad just below the hip crease'],
        ['לרדת בשליטה ולעלות עד קו ישר', 'Lower under control and rise to a straight line'],
        ['להוסיף משקולת צמודה לחזה כשהחזרות קלות', 'Hold a weight against the chest once reps get easy'],
      ],
      bad: [
        ['הקשתה מוגזמת מעבר לקו הישר', 'Overextending past a straight line'],
        ['תנופה מהירה מלמטה', 'Swinging fast out of the bottom'],
      ],
      alt: ['machine-back-extension', 'bird-dog', 'romanian-deadlift', 'glute-bridge'],
    }),
  ex('machine-back-extension', 'trunk_extension', 'פשיטת גו במכונה', 'Machine back extension',
    ['גב תחתון במכונה', 'מכונת גב תחתון', 'back extension machine', 'lower back machine'], {
      eq: ['machine'], p: ['lower_back'], st: ['lower_back'], stab: 5, load: 'total', inc: 5,
      cues: [
        ['לכוון את הציר לגובה האגן ולחגור אם יש חגורה', 'Line the pivot up with the hips and use the belt if there is one'],
        ['ליישר את הגו לאט בטווח נוח', 'Extend slowly through a comfortable range'],
        ['לעלות במשקל בהדרגה', 'Increase the load gradually'],
      ],
      bad: [
        ['דחיפה חזקה מהרגליים במקום מהגו', 'Driving with the legs instead of the trunk'],
        ['תנועה מהירה בקצוות הטווח', 'Moving fast at the ends of the range'],
      ],
      alt: ['back-extension', 'bird-dog', 'cable-pull-through'],
    }),
  ex('bird-dog', 'trunk_extension', 'בירד דוג', 'Bird dog',
    ['ציפור כלב', 'יד ורגל נגדית', 'birddog', 'bird dogs'], {
      eq: ['bodyweight'], p: ['lower_back'], s: ['glutes', 'abs'], stab: 3, load: 'bodyweight', inc: 1, uni: true,
      cues: [
        ['לעמוד על שש ולהאריך יד ורגל נגדיות', 'On hands and knees, reach the opposite arm and leg out'],
        ['להחזיק 3–5 שניות עם אגן ישר', 'Hold 3–5 seconds with a level pelvis'],
        ['לנוע לאט ולהחליף צד', 'Move slowly and switch sides'],
      ],
      bad: [
        ['הרמת הרגל גבוה עד הקשתת הגב', 'Lifting the leg so high that the back arches'],
        ['סיבוב האגן הצידה', 'Rotating the pelvis to the side'],
      ],
      alt: ['back-extension', 'machine-back-extension', 'plank', 'glute-bridge'],
    }),

  /* ---------------------------------------------------------- shrug / wrist */
  ex('shrug', 'shrug', 'הרמות כתפיים לטרפז', 'Shrug',
    ['טרפז', 'טרפזים', 'שראגס', 'משיכות כתפיים', 'shrugs', 'dumbbell shrug', 'traps'], {
      eq: ['dumbbell'], p: ['traps'], s: ['forearms'], st: ['neck'], stab: 3, load: 'perSide', inc: 2,
      cues: [
        ['לעמוד זקוף או בהטיה קלה קדימה', 'Stand tall or lean slightly forward'],
        ['להרים כתפיים ישר למעלה ולעצור שנייה', 'Lift the shoulders straight up and pause for a second'],
        ['להוריד לאט עד מתיחה', 'Lower slowly to a stretch'],
      ],
      bad: [
        ['גלגול כתפיים במעגלים', 'Rolling the shoulders in circles'],
        ['דחיפת הראש קדימה', 'Jutting the head forward'],
      ],
      alt: ['trap-bar-deadlift', 'face-pull'],
    }),
  ex('wrist-curl', 'wrist', 'כפיפת שורש כף היד', 'Wrist curl',
    ['אמות', 'אמה', 'שורש כף יד', 'wrist curls', 'forearm curl', 'forearms'], {
      eq: ['dumbbell', 'bench'], p: ['forearms'], st: ['wrist'], stab: 4, load: 'perSide', inc: 1,
      cues: [
        ['להניח את האמות על הספסל וכפות הידיים מעבר לקצה', 'Rest the forearms on the bench with the hands past the edge'],
        ['להוריד לאט עד מתיחה ואז לכופף', 'Lower slowly to a stretch, then curl up'],
        ['כף יד למעלה לכופפים, כף יד למטה לפושטים', 'Palms up trains the flexors, palms down the extensors'],
      ],
      bad: [
        ['הרמת האמה מהספסל', 'Lifting the forearms off the bench'],
        ['משקל כבד מדי וטווח קצר', 'Too much weight and too little range'],
      ],
      alt: ['hammer-curl', 'barbell-curl', 'cable-curl'],
    }),

  /* --------------------------------------------------------------- mobility */
  ex('knee-to-wall-ankle-mobilization', 'mobility', 'ברך לקיר לניידות קרסול', 'Knee-to-wall ankle mobilization',
    ['ברך לקיר', 'ניידות קרסול', 'גמישות קרסול', 'מוביליטי קרסול', 'knee to wall', 'ankle mobility', 'ankle mobilization', 'dorsiflexion drill'], {
      eq: ['bodyweight'], p: ['calves'], stab: 4, load: 'bodyweight', inc: 1, uni: true,
      cues: [
        ['לעמוד מול קיר עם כף רגל אחת קדימה', 'Face a wall with one foot forward'],
        ['להוביל את הברך אל הקיר בקו האצבע השנייה, עקב צמוד לרצפה', 'Drive the knee to the wall over the second toe with the heel down'],
        ['להרחיק את כף הרגל מעט כשנעשה קל; המרחק מהקיר הוא מדד להתקדמות', 'Move the foot back slightly as it gets easier; distance to the wall tracks progress'],
        ['לעצור אם מופיעה צביטה כואבת בקדמת הקרסול', 'Stop if there is a painful pinch at the front of the ankle'],
      ],
      bad: [
        ['עקב שמתרומם', 'Letting the heel lift'],
        ['קריסת קשת כף הרגל פנימה', 'Letting the arch collapse inward'],
      ],
      alt: ['weighted-calf-stretch', 'single-leg-calf-raise'],
    }),
  ex('weighted-calf-stretch', 'mobility', 'מתיחת תאומים עם משקל', 'Weighted calf stretch',
    ['מתיחת תאומים', 'מתיחת שוקיים', 'מתיחת שוק', 'calf stretch', 'loaded calf stretch'], {
      eq: ['dumbbell'], p: ['calves'], st: ['ankle'], stab: 3, load: 'total', inc: 2, uni: true,
      cues: [
        ['לעמוד על קצה מדרגה עם משקולת ביד אחת ותמיכה ביד השנייה', 'Stand on a step edge with a dumbbell in one hand and support in the other'],
        ['להוריד עקב לאט ולהחזיק 30–60 שניות', 'Lower the heel slowly and hold 30–60 seconds'],
        ['ברך ישרה לתאומים, ברך כפופה קלות לשריר הסוליה', 'Straight knee for the gastrocnemius, slightly bent for the soleus'],
        ['לרשום שניות במקום חזרות', 'Log seconds as reps'],
      ],
      bad: [
        ['קפיצות בקצה הטווח', 'Bouncing at the end of the range'],
        ['התקדמות דרך כאב חד', 'Pushing through sharp pain'],
      ],
      alt: ['knee-to-wall-ankle-mobilization', 'single-leg-calf-raise', 'standing-calf-raise'],
    }),
];
