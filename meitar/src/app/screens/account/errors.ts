import { ApiError } from '../../lib/api';
import { t } from '../../lib/i18n';
/** Every server refusal in one plain sentence that says what to do next. */
export function errText(e: unknown): string {
  const c = e instanceof ApiError ? e.code : ((e as { code?: string } | null)?.code ?? 'unknown');
  switch (c) {
    case 'offline': return t('אין חיבור לשרת. כדאי לבדוק את הרשת ולנסות שוב.', 'Can’t reach the server. Check your connection and try again.');
    case 'bad_credentials': return t('שם המשתמש או הסיסמה לא נכונים.', 'Wrong username or password.');
    case 'username_taken': return t('שם המשתמש הזה תפוס. צריך לבחור אחר.', 'This username is taken. Choose another.');
    case 'invite_required': return t('ההרשמה פתוחה למוזמנים בלבד. צריך קוד הזמנה ממי שכבר משתמש באפליקציה.', 'Sign-up is by invitation. Ask someone who already uses the app for a code.');
    case 'bad_invite': return t('ההזמנה לא בתוקף: היא בוטלה, נוצלה או פגה. צריך לבקש קישור חדש.', 'This invitation was cancelled, used up or has expired. Ask for a new link.');
    case 'bad_setup_code': return t('קוד ההקמה לא נכון, או שכבר יש מנהל לאפליקציה.', 'The setup code is wrong, or the app already has an administrator.');
    case 'account_disabled': return t('החשבון הושבת על ידי מנהל האפליקציה. הנתונים במכשיר לא נפגעו.', 'This account was disabled by the administrator. Data on this device is untouched.');
    case 'rate_limited': { const m = e instanceof ApiError && e.retryAfter ? Math.ceil(e.retryAfter / 60) : null; return m ? t(`יותר מדי ניסיונות. אפשר לנסות שוב בעוד ${m === 1 ? 'דקה' : `${m} דקות`}.`, `Too many attempts. Try again in ${m} min.`) : t('יותר מדי ניסיונות. אפשר לנסות שוב בעוד כמה דקות.', 'Too many attempts. Try again in a few minutes.'); }
    case 'too_many': return t('הגעת למספר המרבי. צריך לבטל אחד קיים לפני שיוצרים חדש.', 'You reached the limit. Remove one before creating another.');
    case 'unauthorized': return t('ההתחברות פגה. צריך להתחבר שוב.', 'Your session expired. Sign in again.');
    case 'not_found': return t('לא נמצא. אולי זה בוטל בינתיים.', 'Not found. It may have been removed.');
    case 'quota': return t('החשבון מלא. אפשר למחוק נתונים ישנים כדי לפנות מקום.', 'The account is full. Delete old data to make room.');
    case 'clock_skew': return t('השעון במכשיר לא מדויק. כדאי להפעיל ״תאריך ושעה אוטומטיים״.', 'This device’s clock is off. Turn on automatic date and time.');
    case 'server_misconfigured': return t('השרת עדיין לא הוגדר עד הסוף. מנהל האפליקציה צריך להשלים את ההתקנה.', 'The server isn’t fully set up yet. The administrator needs to finish installing it.');
    default: return t('משהו השתבש בשרת. לא נשמר שינוי, ואפשר לנסות שוב.', 'Something went wrong on the server. Nothing was changed; try again.');
  }
}
