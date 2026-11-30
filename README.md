<div align="center">

[English](README.en.md) · **עברית**

# ✍️ whiteboard-video

**סרטוני לוח לבן, שנכתבים בקוד.**

<div dir="rtl">

סקיל ל-Claude Code ול-Codex: יד אמיתית כותבת, מציירת וצובעת את הסיפור שלכם על הלוח,
מרנדרת ל-MP4 ומסנכרנת את הקריינות לכל קו. הרינדור לא עולה שקל.

</div>

[**לדף ולדמואים ←**](https://malachi-user.github.io/whiteboard-video/) &nbsp;·&nbsp;
[התקנה](#התקנה) &nbsp;·&nbsp; [איך זה עובד](#איך-זה-עובד) &nbsp;·&nbsp; [SKILL.md](SKILL.md)

<br>

<img src="docs/media/english.gif" width="250" alt="יד כותבת Your Monday without a system ומציירת טלפון מוצף בהודעות">
&nbsp;&nbsp;
<img src="docs/media/characters.gif" width="250" alt="יד משרטטת דמות של בעל עסק ואז צובעת אותה">
&nbsp;&nbsp;
<img src="docs/media/narrated.gif" width="250" alt="סרטון הסבר בעברית שנכתב מימין לשמאל">

<sub>דוגמה באנגלית · דמויות בקו מתאר ואז בצבע · עברית עם קריינות, מימין לשמאל</sub>

<br><br>

<a href="https://esekchacham.co.il/?utm_source=github&utm_medium=readme"><img src="docs/media/esek-chacham-logo.webp" width="220" alt="עסק חכם"></a>

<sub>פרויקט קוד פתוח של <a href="https://esekchacham.co.il/?utm_source=github&utm_medium=readme">עסק חכם</a></sub>

</div>

---

<div dir="rtl">

## למה

סרטוני הסבר בסגנון לוח לבן ממירים טוב, אבל הדרך הרגילה להכין אותם היא מנוי לכלי, ידיים מספריית מלאי ושעות על ציר זמן.
הסקיל הזה נותן לסוכן הקוד שלכם לכתוב את כל הסרטון כקובץ JavaScript קצר ולרנדר אותו על המחשב שלכם:

- **יד אמיתית**, לא מצוירת: צילום של יד, עם חוד המרקר מעוגן לקו.
- **כתב יד שכותב את עצמו**, אות אחרי אות: משמאל לימין באנגלית, מימין לשמאל בעברית ובערבית.
- **קווי מרקר עם רעד טבעי** לצורות, חצים, גרפים וכל אייקון SVG בגודל 24x24 (בסגנון Lucide).
- **דמויות בקו מתאר ואז בצבע**: כל איור שטוח הופך לקווי מתאר, נתיבי עט ואזורי צבע שהיד ממלאת.
- **תנועות מצלמה** בין "עמודים" של הלוח, חריקות מרקר, "ווש" ומוזיקת רקע אופציונלית שמסונתזת בקוד.
- **קריינות מסונכרנת** משפט אחרי משפט לציור שהיא מתארת, עם הנמכת מוזיקה אוטומטית ואיזון עוצמה ל-‎-14 LUFS.
- **בדיקה ויזואלית מובנית**: גיליון פריימים, פריימים בגודל מלא ודוח על פריימים קפואים, ריקים או מהבהבים לפני הרינדור.
- **אנכי 1080x1920** כברירת מחדל, מוכן לרילס, לשורטס ולטיקטוק.

## התקנה

</div>

```bash
# Claude Code (לכל הפרויקטים)
git clone https://github.com/malachi-user/whiteboard-video ~/.claude/skills/whiteboard-video
cd ~/.claude/skills/whiteboard-video/studio && npm install

# Codex
git clone https://github.com/malachi-user/whiteboard-video ~/.codex/skills/whiteboard-video
cd ~/.codex/skills/whiteboard-video/studio && npm install
```

<div dir="rtl">

דרישות: Node 22 ומעלה, Google Chrome או Chromium (או להגדיר `CHROME=/path`), ו-ffmpeg.
לאריזת ידיים ודמויות משלכם: `python3 -m pip install pillow numpy scipy`.

ואז מבקשים מהסוכן:

> תכין סרטון לוח לבן של 30 שניות שמסביר איך תהליך הקליטה שלנו עובד.

## לנסות בלי סוכן

</div>

```bash
cd studio
node render.mjs films/starter-en.html --grid 24   # גיליון פריימים ב-out/starter-en-grid.jpg
node render.mjs films/starter-en.html             # out/starter-en.mp4 (35 שניות, מוזיקה מסונתזת בקוד)
```

<div dir="rtl">

## איך זה עובד

</div>

```
 1 Script        שלושה עמודים: בעיה ← פתרון ← שורה תחתונה
 2 Board         text() · path() · svg() · char() · pan()  בקובץ HTML אחד
 3 Visual QA     --grid / --only / --qa
 4 Narration     כל מנוע TTS, שורה אחת לכל קריאה, מחולקת למשפטים לפי השתיקות
 5 Render        headless Chrome → frames piped into ffmpeg → MP4
 6 Mix           mix-vo.mjs: sample-accurate placement, ducking, -14 LUFS
```

<div dir="rtl">

לוח הוא פשוט קוד:

</div>

```js
text({ str: 'Less chaos.', x: 540, y: 3680, size: 180, family: HEAD, color: INK, dur: 1.3 });
path({ paths: P.line(220, 3924, 860, 3930), color: 'rgba(255,214,61,.75)', width: 96, dur: .55 }); // highlighter
path({ paths: svg('M4 12 L10 18 21 5', 235, 3040, 7), color: INK, width: 9, dur: .7 });             // a check icon
char({ slug: 'owner-happy', x: 540, y: 2000, hgt: 1360, drawDur: 4.6, colorDur: 5 });           // outline, then color
pan(3240);                                                                                          // next page
```

<div dir="rtl">

## מה יש בפנים

</div>

```
SKILL.md                 המתכון שהסוכן עובד לפיו
references/              פרומפטים ליצירת יד חדשה ודמויות חדשות בכל מודל תמונות
studio/
  render.mjs             film → MP4 / contact sheet / frames / QA report
  mix-vo.mjs             מיקום קריינות, הנמכת מוזיקה ואיזון עוצמה
  films/                 whiteboard-synced (התבנית המומלצת, מנוע v2), דוגמה באנגלית, דמו בעברית, דמו עם קריינות, דמויות בקו ואז בצבע
  dev/                   wb-sync.mjs: בדיקה אוטומטית שהדיו מופיע רק מתחת ליד
  films/lib/             היד, גופני כתב יד, דמויות ארוזות
  assets/                pack_hand.py · pack_color_char.py · pack_codex_asset.py + תמונות מקור
  engine/                מנוע Canvas 2D / WebGL / WebAudio
docs/                    דף הנחיתה (GitHub Pages), עברית בשורש ואנגלית ב-/en/
```

<div dir="rtl">

## מה עולה כסף

| חלק | עלות |
|---|---|
| לוח, יד, אריזת דמויות, אפקטים, מוזיקה מסונתזת, רינדור, מיקס | **0 ₪**, רץ על המחשב שלכם |
| קריינות | כמה שעולה מנוע ה-TTS שלכם (אופציונלי) |
| יד חדשה או דמויות חדשות | קריאה אחת למודל תמונות לכל אחת (אופציונלי, הריפו מגיע עם יד ושתי דמויות) |
| מוזיקה חיצונית | אופציונלי |

הסקיל מורה לסוכן להציג את העלויות האלה ולחכות לאישור שלכם לפני כל קריאה ל-API בתשלום.

## הקהילה: בונים בבינה

**בונים בבינה** היא קהילת וואטסאפ של עסק חכם לבניית אתרים, אפליקציות ואוטומציות עם AI.
בקבוצה משתפים סקילים כמו זה, מדריכים, כלים חדשים ותוצרים אמיתיים, ושואלים כשנתקעים.
באתר של הקהילה כל הפוסטים מהקבוצה מסודרים לפי נושאים, כדי שאפשר יהיה לחזור אליהם ולחפש.

[**להצטרפות לקבוצת הוואטסאפ**](https://chat.whatsapp.com/FSlUqgKeBHTAup4jabhl4g) &nbsp;·&nbsp; [**לאתר בונים בבינה**](https://bonim.esekchacham.co.il/?utm_source=github&utm_medium=readme)

## רוצים סרטון כזה לעסק שלכם?

**עסק חכם** הופך עסקים למערכות חכמות: פחות עומס, יותר שליטה, יותר צמיחה.
הסקיל הזה נולד מתוך העבודה היומיומית שלנו עם עסקים, ואנחנו משתפים אותו בחינם.
אם אתם מעדיפים שמישהו יבנה לכם סרטוני הסבר, תוכן או מערכות עבודה, בלי לגעת בקוד:

[**לאתר של עסק חכם**](https://esekchacham.co.il/?utm_source=github&utm_medium=readme) &nbsp;·&nbsp; [**דברו איתנו בוואטסאפ**](https://wa.me/972542207149)

## קרדיטים

- המנוע מבוסס על [Motion Forge](https://github.com/arielaizn/motion-forge-plugin) של Ariel Aizenshtat · PixMind Studio (MIT).
- גופנים: Caveat, גברת לוין, Playpen Sans Hebrew ואחרים, ברישיון SIL Open Font License 1.1 (`studio/fonts/OFL.md`).
- נבנה על ידי [מלאכי גוטמן](https://github.com/malachi-user) · [עסק חכם](https://esekchacham.co.il/?utm_source=github&utm_medium=readme). רישיון MIT.

</div>
