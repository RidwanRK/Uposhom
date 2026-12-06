# Uposhom UX test report: 45 fixes across three roles

All three roles can get through their main journeys. Four problems put medicine safety at risk: the progress ring says “100% done” while doses are still due, there is no undo after “I took it”, the screen doesn't make clear whose medicines are showing, and a medicine can't be edited or stopped. The pharmacy and member-phone roles also inherit screens built for patients.

**Tested:** 3 December 2026 · web preview with the mock API (`pnpm web:mock`), branch Ridwan at 4a03e78 · phone-sized viewport (400×860)

**Severity**

- **Must fix:** risk to medicine safety or trust
- **Should fix:** breaks or confuses a journey
- **Polish:** friction or inconsistency

| Role | Must fix | Should fix | Polish | Total |
|---|---:|---:|---:|---:|
| Family admin | 4 | 10 | 12 | 26 |
| Family member | 0 | 2 | 4 | 6 |
| Pharmacy | 0 | 4 | 2 | 6 |
| Sign-up & onboarding | 0 | 3 | 4 | 7 |
| **Total** | **4** | **19** | **22** | **45** |

Screenshot file names (`shots/…`) refer to images in the online report. They are not included in this file.

---

## Fix these eight first

In order of risk to the person taking the medicine, then by how many users hit it.

1. **Make the progress ring honest.** It shows the on-time rate so far but is labelled “done”, so 2 doses left reads as 100% complete. (FA-1)
2. **Add undo to “খেয়েছি” (I took it).** One mistaken tap on a critical medicine stops the family alert, and there's no way back. (FA-2)
3. **Always show whose medicines are on screen.** When the admin views বাবা, only a small avatar says so. (FA-3)
4. **Give each medicine a page with Edit and Stop.** Today a confirmed medicine can't be changed, stopped or even opened. (FA-4)
5. **Give pharmacies their own onboarding, plan and settings.** They are asked for camera access “for prescriptions” and shown the Family plan. (PH-1, PH-2, PH-5)
6. **Member phone: drop camera and mic, add “call my caregiver”.** An elderly member is asked for permissions they can't use, and has no way to reach help. (FM-1, FM-2)
7. **Fix three wrong messages.** Add-member error talks about medicines; the free-plan banner says you can still add; a member with no medicines is “all taken”. (FA-6, FA-7, FA-8)
8. **Label every input for screen readers.** Every field announces as “Input Field” because gluestack's default aria-label overrides ours. (SO-3)

---

## Family admin

Journeys: sign in as the demo admin (Premium, 3 profiles) and as a new free account; Home dose actions; switching profile; alerts; voice; manual add and scan entry; Family tab; profile details and member phone code; Vault (medicines, reports, history); Services drug finder; symptoms and red flag; Settings; Premium upgrade end to end.

### FA-1 · Must fix · The progress ring says “100% done” while doses are still due

- **Seen:** Home hero: “আজ আরও ২টি ওষুধ বাকি” beside a full ring “১০০% সম্পন্ন”. For বাবা: 5 left and “৫০% সম্পন্ন”. The number is the on-time rate of doses due so far, but সম্পন্ন means complete. The Family cards and profile header repeat it.
- **Fix:** Make the ring today's progress: taken out of all of today's doses (“২/৪”), with “বাকি ২টি” under it. If the on-time rate matters, show it elsewhere as “সময়মতো ১০০%”.
- **Where:** `home.adherence` and `family.adherence` in `bn.ts` (lines 171, 279); `app/(tabs)/index.tsx` uses `adherenceRate`.
- **Screenshot:** `shots/09-home-new.png`

### FA-2 · Must fix · There's no undo after “খেয়েছি” (I took it)

- **Seen:** Tapping “খেয়েছি” turns the card green straight away. A done card has no actions at all, so a mistaken tap (easy with big buttons stacked under each card) can't be reversed. For a critical medicine it also stops the missed-dose alert to the family.
- **Fix:** Show a 6–8 second snackbar, “খাওয়া হয়েছে · ফিরিয়ে নিন”, before the action is sent. Also let a done card be tapped to change its status (“ভুল হয়েছে”), logged for the caregiver.
- **Where:** `src/components/DoseCard.tsx`: the `DONE` set removes all actions.
- **Screenshot:** `shots/12-taken.png`

### FA-3 · Must fix · It isn't clear whose medicines are on screen

- **Seen:** After switching to বাবা, the only cue is the small avatar and a cut-off name in the top bar. The greeting still says “শুভ সকাল, ডেমো অ্যাডমিন” and the hero says “আজকের রুটিন”. Vault, Voice and Symptoms don't name the person at all. A caregiver can easily mark the wrong person's dose.
- **Fix:** Put the name in the hero (“বাবার আজকের রুটিন”) and tint the top bar or hero with the person's colour while viewing someone else. Add the “কার জন্য” picker from the confirm screen to Voice and Symptoms.
- **Where:** `app/(tabs)/index.tsx`, `app/voice.tsx`, `app/symptoms.tsx`.
- **Screenshot:** `shots/13b-father-home.png`

### FA-4 · Must fix · A medicine can't be opened, edited or stopped after it's confirmed

- **Seen:** Vault “চলমান ওষুধ” rows aren't tappable, and the app has no medication endpoints. If the doctor changes the dose or stops a drug, the reminders carry on. The list is built from today's doses, so an SOS or alternate-day medicine drops off it.
- **Fix:** Add a medicine page reached from Vault and from a dose card: schedule, days left, pill count, prescription photo, plus “নিয়ম বদলান” and “বন্ধ করুন” with a reason. This needs list/patch/stop endpoints (workstreams B and D).
- **Where:** `app/(tabs)/vault.tsx:84` (comment: no prescription-list endpoint); `src/api/endpoints.ts`.
- **Screenshot:** `shots/19-vault.png`

### FA-5 · Should fix · An overdue dose is shown as the “next medicine”

- **Seen:** For বাবা the hero reads “পরের ওষুধ · সকাল ০৮:০০ মেটফর্মিন ৫০০” at about 11 a.m. That dose is overdue. The overdue card also sits below a taken card in the list.
- **Fix:** When something is overdue, the hero line turns amber: “দেরি হয়েছে · সকাল ০৮:০০ মেটফর্মিন”. Pin overdue cards above the time sections.
- **Where:** Hero in `app/(tabs)/index.tsx`.
- **Screenshot:** see FA-3.

### FA-6 · Should fix · Family cards say “all taken” for people who still have doses due, or have no medicines at all

- **Seen:** আমি (সালমা) shows “সব ওষুধ খাওয়া হয়েছে” with 2 doses still to come. A just-added member with no medicines shows the same line plus “— সম্পন্ন”.
- **Fix:** Use three states: “এখন পর্যন্ত ঠিক আছে · আরও ২টি বাকি”, “জরুরি ওষুধ মিস হয়েছে”, and for no medicines “এখনো কোনো ওষুধ নেই” with a Scan button.
- **Where:** `family.statusOk` in `bn.ts:280`; `app/(tabs)/family.tsx`.
- **Screenshot:** `shots/23d-added.png`

### FA-7 · Should fix · Adding a member with no name shows a prescription error

- **Seen:** Pressing “সদস্য যোগ করুন” with an empty name shows “সব ওষুধের নাম, নিয়ম ও দিন ঠিকমতো দিন।” (give every medicine's name, dose and days) at the bottom. The name field isn't highlighted.
- **Fix:** Show “সদস্যের নাম লিখুন” under the name field, in its error state, and move focus to it.
- **Where:** `app/add-dependent.tsx:54` uses `t('confirm.needFix')`.
- **Screenshot:** `shots/23c-add-empty.png`

### FA-8 · Should fix · The free-plan banner reads as if you can still add someone

- **Seen:** After the second person is added, the banner still says “বিনামূল্যে আপনি আর একজন সদস্য (মোট ২ জন) রাখতে পারেন”. The add button is gone, but the copy says one more is allowed.
- **Fix:** Make it depend on the count. At the limit: “ফ্রি প্ল্যানে ২ জনের জায়গা পূর্ণ। আরও সদস্য যোগ করতে প্রিমিয়াম নিন।” Below it: “আরও ১ জন যোগ করতে পারবেন”.
- **Where:** `family.limit` in `bn.ts:278`.
- **Screenshot:** see FA-6.

### FA-9 · Should fix · Manual add uses the scan screen's words, and its errors are generic and stick

- **Seen:** “নিজে লিখে যোগ করুন” opens “প্রেসক্রিপশন যাচাই” with “ছবির সাথে মিলিয়ে প্রতিটি তথ্য দেখুন”, but there is no photo. On submit, the name field shows the whole-form message, and it stays red while you type. The schedule shows “নিয়মটি বোঝা যায়নি” although nothing was typed.
- **Fix:** In manual mode, title it “ওষুধ যোগ করুন” and drop the photo line. Use field errors (“ওষুধের নাম লিখুন”, “কখন খাবেন বেছে নিন”) that clear as soon as the field changes.
- **Where:** `app/confirm.tsx`, `src/components/ConfirmItemCard.tsx`.
- **Screenshots:** `shots/16d-manual-typeahead.png`, `shots/16e-manual-mid.png`

### FA-10 · Should fix · Abnormal lab results are shown in calm green

- **Seen:** Fasting glucose “৮.৫ mmol/L” (High) and HbA1c “৬.৯%” (High) are the largest text on the screen, in teal. Only a small chip says high.
- **Fix:** Colour the value by status: amber for high or low, crimson for critical, teal only for normal. Add a small range bar with the value marked.
- **Where:** `app/report/[id].tsx`.
- **Screenshot:** `shots/20-report.png`

### FA-11 · Should fix · Premium hides the price and uses English jargon on the main button

- **Seen:** The price is mid-paragraph (“৩০ টাকা (৳৩০)”, said twice). The button reads “নিশ্চিত করুন (Confirm Carrier Subscription)”. Nothing compares Free with Premium.
- **Fix:** Put “৳৩০ / মাস” large in the hero, add a two-column Free vs Premium list, and label the button “মাসে ৳৩০-এ প্রিমিয়াম নিন”.
- **Where:** `src/components/PremiumView.tsx`, `premium.*` in `bn.ts`.
- **Screenshot:** `shots/24-premium.png`

### FA-12 · Should fix · Premium number and code steps: errors are easy to miss and give no way forward

- **Seen:** A rejected number shows small red text under the button, “এই নম্বরটি ব্যবহার করা যাচ্ছে না”, with no reason or next step. The number field has no format hint. The SMS code step isn't focused, is a plain box (5 digits) rather than the 6 boxes used elsewhere, and has no resend or timer.
- **Fix:** Put the error under the field and say what to do (for example which operators work). Add a “01XXXXXXXXX” hint. Reuse `OtpBoxes` with 5 cells, autofocus, and add a resend countdown.
- **Where:** `src/components/SubscribeOtpSheet.tsx`.
- **Screenshots:** `shots/24f-phone-rejected.png`, `shots/24g-sms-code.png`

### FA-13 · Should fix · Premium pending and success states use platform words and lead with “cancel”

- **Seen:** Pending: “ক্যারিয়ারের নিশ্চিতকরণের অপেক্ষায়… Applink থেকে কোনো এসএমএস আসে”, with a spinner and no way out. Success: the main button is “সাবস্ক্রিপশন বাতিল করুন”, and there's no next step. Three strings tell users to dial `*১৯৫#`, which conflicts with the no-USSD decision. A dial code also can't be typed in Bangla digits, and STOP names no number to send it to.
- **Fix:** Pending: “অপারেটর নিশ্চিত করলেই চালু হবে। আপনি অ্যাপ ব্যবহার চালিয়ে যেতে পারেন।” plus a Home button. Success: celebrate, then offer “সদস্য যোগ করুন”, with cancel as a quiet link. Check the `*১৯৫#` lines with the Applink owner, and print any code in Latin digits with the shortcode for STOP.
- **Where:** `bn.ts` lines 348, 578, 654; `PremiumView.tsx`.
- **Screenshots:** `shots/24h-after-code.png`, `shots/24i-premium-done.png`

### FA-14 · Should fix · Most alerts tell you to act but give no button

- **Seen:** “এসএমএস পৌঁছায়নি… ফোন করে জানান” has no Call button. “ওষুধ শেষ হয়ে আসছে · রিফিল করুন” has no link to a pharmacy. Alerts name medicines in Latin (“Metformin 500”) while Home uses Bangla.
- **Fix:** Give each alert type its action: Call, “ফার্মেসি খুঁজুন” (Services with the drug filled in), “অ্যাপয়েন্টমেন্ট দেখুন”. Use the same Bangla-first name as Home.
- **Where:** `app/alerts.tsx`.
- **Screenshot:** `shots/14-alerts.png`

### FA-15 · Polish · Scan, the main way to add medicines, is at the bottom of Home

- **Seen:** “কী করতে চান?” (Scan, Symptoms, Ask, Find) comes after every dose card. With 6 or more doses a day it's several screens down. The camera icon in the top bar has no label.
- **Fix:** Move a compact action row under the hero, or add a labelled “স্ক্যান” button. For a new account, make “প্রথম প্রেসক্রিপশন স্ক্যান করুন” the hero.
- **Where:** `app/(tabs)/index.tsx`.
- **Screenshot:** `shots/09c-home-new-scrolled2.png`

### FA-16 · Polish · Family card colours mix “who” with “something's wrong”

- **Seen:** Each person gets a tint (blue, peach, mint). Peach is also the alert colour: বাবা's missed-critical card is peach, and so is a brand-new বাবা card with no problem. Mint reads as “healthy”.
- **Fix:** Keep cards neutral white. Show identity through the avatar, and use colour only for status (amber or crimson edge and dot).
- **Where:** `app/(tabs)/family.tsx`.
- **Screenshot:** `shots/17-family.png`

### FA-17 · Polish · The profile page is one long scroll with two save models

- **Seen:** Details, meal times, quiet hours, linked people, appointments, member phone and remove are all on one page. Role chips seem to apply at once while the Save button stays grey. “সরিয়ে দিন” (remove a person) is a green link. A name tag repeats the name (“বাবা (আবুল কালাম)” + “বাবা”), and age shows as Latin “68”.
- **Fix:** Split it into segments: তথ্য · সময় · যুক্ত মানুষ · ফোন. Use one save model, say “সংরক্ষণ হয়েছে” after each change, and make remove red with a confirm step.
- **Where:** `app/profile/[id].tsx`.
- **Screenshot:** `shots/18c-profile3.png`

### FA-18 · Polish · The history chart's months have no years and look out of order

- **Seen:** The bars read জানুয়ারি, ডিসেম্বর, জানুয়ারি, ফেব্রুয়ারি, নভেম্বর, with two Januaries and no years. Nothing says what the numbers count.
- **Fix:** Label bars “ডিসে ’২৪”, “জানু ’২৫”, and title the chart with what it counts: “শ্বাসকষ্টের ওষুধ, মাসে কতবার”.
- **Where:** `src/components/HistoryView.tsx`.
- **Screenshot:** `shots/19d-history.png`

### FA-19 · Polish · Vault labels repeat “ভল্ট”, and the prescription segment has no prescriptions

- **Seen:** The segments read “প্রেসক্রিপশন ভল্ট · ল্যাব রিপোর্ট ভল্ট · স্বাস্থ্য ইতিহাস” and wrap in large text. The first shows current medicines, not the prescription photos.
- **Fix:** Rename the segments “ওষুধ · রিপোর্ট · ইতিহাস”, and keep confirmed prescription images reachable from the medicine page (FA-4).
- **Where:** `vault.seg*` in `bn.ts`.
- **Screenshot:** see FA-4.

### FA-20 · Polish · Small Bangla-first slips in drug entry and cards

- **Seen:** Typeahead shows the Latin brand first (“Napa নাপা”). The strength placeholder “500mg” looks like a filled value. “খাবার আগে (AC)” wraps in the segment control. Cards repeat the strength: “(Napa Extra 500mg+65mg)” and “৫০০+৬৫ মি.গ্রা.”.
- **Fix:** Show the Bangla name first, use “যেমন: ৫০০” as the placeholder, shorten the segments to “খাবার আগে / পরে / সাথে”, and drop the strength from the Latin name line.
- **Where:** `ConfirmItemCard.tsx`, `DoseCard.tsx`, `src/utils/drug.ts`.

### FA-21 · Polish · Symptom follow-up is six free-text questions

- **Seen:** “প্রশ্ন ১ / ৬ · সমস্যাটি কখন থেকে শুরু হয়েছে?” with an empty text box each time. That is hard for older users and on a small keyboard.
- **Fix:** Offer quick-reply chips for common answers (আজ, ১–২ দিন, এক সপ্তাহের বেশি), keep the mic and text as a fallback, and show who the symptoms are for.
- **Where:** `app/symptoms.tsx`.
- **Screenshot:** `shots/25c-symptom-followup.png`

### FA-22 · Polish · The voice screen labels an empty box “what you said”

- **Seen:** Before you speak, the text box is titled “আপনি যা বলেছেন (ঠিক করে নিতে পারেন)”. The mic has no “tap and speak” label, and a disclaimer appears above the answer.
- **Fix:** Before speaking: “অথবা লিখে জিজ্ঞাসা করুন”. After: “আপনি যা বলেছেন”. Label the mic “চাপ দিয়ে বলুন”, and move the disclaimer below the answer in smaller text.
- **Where:** `app/voice.tsx`.
- **Screenshot:** `shots/15-voice.png`

### FA-23 · Polish · New member defaults to “বাবা” and skips allergies

- **Seen:** The relationship is pre-selected as বাবা, so a rushed admin saves the wrong label. Allergies, which the confirm step checks against, can only be added later from the profile.
- **Fix:** Leave relationship unselected and require a choice. Add an optional allergy field (“অ্যালার্জি থাকলে লিখুন”) to the add-member form.
- **Where:** `app/add-dependent.tsx`.
- **Screenshot:** `shots/23b-add-member.png`

### FA-24 · Polish · Settings: a developer item, sign-out in the middle, no account section

- **Seen:** “ডেভেলপার” is listed for every user. Sign out sits between Help and Privacy. Notification permission shows a “−” icon rather than its state. Unlimited scans show as “৩ / ৯৯৯”. There's nowhere to see your email, change your name or change your password.
- **Fix:** Show Developer only when `isAdmin`. Add an Account section at the top (name, email, change password). Show permission as “বন্ধ · চালু করুন”, unlimited as “সীমাহীন”, and put sign out last.
- **Where:** `app/settings.tsx`.
- **Screenshot:** `shots/22b-settings2.png`

### FA-25 · Polish · Skipping because the medicine ran out leads nowhere

- **Seen:** Choosing the skip reason “ওষুধ শেষ” just records the skip.
- **Fix:** Follow it with “কাছের ফার্মেসিতে খুঁজুন?”, which opens Services with the drug filled in. The partner pharmacies are already there.
- **Where:** `app/(tabs)/index.tsx` skip sheet.
- **Screenshot:** `shots/12b-skip.png`

### FA-26 · Polish · A new account has an unread alert before doing anything

- **Seen:** A fresh sign-up shows a red “১” on the bell. Alerts on day one teach people to ignore the badge.
- **Fix:** Start new accounts at zero, or make the first item a welcome tip that doesn't count toward the badge.
- **Where:** Mock seed and `TopBar.tsx`. Check the live server's behaviour too.

---

## Family member (own phone)

Journeys: “আমি পরিবারের সদস্য” → six-digit code → onboarding → Home as বাবা, Vault, Services, the phone menu (large text, disconnect), and the admin's side of making the code.

### FM-1 · Should fix · Member phones are asked for camera and microphone they can't use

- **Seen:** After pairing, the member goes through the same three steps, including camera “প্রেসক্রিপশনের ছবি তুলতে” and microphone. The member gate then blocks Scan, Voice and Symptoms.
- **Fix:** Skip camera and microphone when the role is `FAMILY_MEMBER`, so onboarding is just notifications plus battery setup.
- **Where:** `app/(auth)/permissions.tsx` (no role check); `MEMBER_ALLOWED` in `app/_layout.tsx`.
- **Screenshot:** `shots/07-perm3.png`

### FM-2 · Should fix · An elderly member has no way to call their caregiver

- **Seen:** The member's menu offers large text and disconnect. Nowhere on the phone is there a way to reach the person who manages their medicines, which is the first thing they'll need when confused or out of pills.
- **Fix:** Add a large “সালমাকে ফোন করুন” button on member Home (below the hero) and in the menu, using the admin's or secondary caregiver's number.
- **Where:** `src/components/MemberSheet.tsx`, member Home.
- **Screenshot:** `shots/33-member-settings.png`

### FM-3 · Polish · The member is greeted by the admin's label for them

- **Seen:** “শুভ সকাল, বাবা (আবুল কালাম)”: on his own phone, the father is called “Father”. The relation is the admin's point of view.
- **Fix:** On member phones, greet by name only: “শুভ সকাল, আবুল কালাম”.
- **Where:** Greeting in `app/(tabs)/index.tsx`.
- **Screenshot:** `shots/32-member-home.png`

### FM-4 · Polish · “কী করতে চান?” heads a single tile

- **Seen:** For members, the quick-action section shows only “ওষুধ খুঁজুন” under a full heading, which looks broken.
- **Fix:** Hide the section for members, or show one full-width card: “ওষুধ বা ফার্মেসি খুঁজুন”.
- **Where:** `app/(tabs)/index.tsx`.
- **Screenshot:** `shots/32c-member-home3.png`

### FM-5 · Polish · A permanent explainer takes the best spot on member Home

- **Seen:** “এটি বাবা (আবুল কালাম)-এর ফোন। পরিবারের অ্যাডমিন যাঁদের তথ্য…” sits under the hero on every visit and pushes the doses down.
- **Fix:** Show it once after pairing, then keep it in the menu sheet, where the same text already appears.
- **Where:** Member banner in `app/(tabs)/index.tsx`.
- **Screenshot:** see FM-3.

### FM-6 · Polish · Large text squeezes names and wraps tabs

- **Seen:** With large text on, which the member phone uses, the “জরুরি ওষুধ (Critical)” chip squeezes “মেটফর্মিন ৫০০” onto two lines, and Vault segments wrap to two lines each.
- **Fix:** Put the critical chip on its own line under the name, and use the shorter segment labels from FA-19.
- **Where:** `app/(tabs)/vault.tsx`.
- **Screenshot:** `shots/34-member-vault.png`

---

## Pharmacy owner

Journeys: pharmacy sign-up → onboarding → Stock (search, add from catalogue, toggle), Subscription, Store profile, Settings.

### PH-1 · Should fix · Pharmacies get the patient onboarding

- **Seen:** A new pharmacy owner is asked for notifications “ওষুধের সময় হলে মনে করিয়ে দিতে”, camera “প্রেসক্রিপশনের ছবি তুলতে” and microphone, then the medicine-alarm battery setup. None of these apply to them.
- **Fix:** For `PHARMACY_OWNER`, replace onboarding with a short setup: shop name, phone, location pin. Ask for notifications only if partner updates use them, with matching copy.
- **Where:** `app/(auth)/permissions.tsx`, `app/battery-setup.tsx`.
- **Screenshot:** `shots/41b-pharma-perm2.png`

### PH-2 · Should fix · The pharmacy subscription screen shows the Family plan

- **Seen:** Under the partner benefits, the plan card is titled “প্রিমিয়াম পরিবার প্ল্যান”, with the family price text and the same English button.
- **Fix:** Give `PremiumView` a plan prop and pharmacy copy: “পার্টনার ফার্মেসি প্ল্যান”, its own price, and what changes for customers once active.
- **Where:** `app/(pharmacy)/subscription.tsx` renders `PremiumView`; `premium.title` at `bn.ts:546`.
- **Screenshot:** `shots/44-pharma-sub.png`

### PH-3 · Should fix · The store profile ignores the sign-up name and doesn't ask for the phone

- **Seen:** Signed up as “রহমান ফার্মেসি”, the profile shows “আপনার ফার্মেসি”. The phone is empty and not marked required, yet patients see “ফোন করে অর্ডার করুন” on pharmacy cards. Nothing tells a new owner they're invisible to customers until this is done.
- **Fix:** Prefill the name from sign-up and mark phone and location required. Show a setup checklist at the top of Stock until it's done: “৩টির ২টি ধাপ বাকি · গ্রাহকরা এখনো আপনাকে দেখতে পাচ্ছেন না”.
- **Where:** `app/(pharmacy)/profile.tsx`, `stock.tsx`.
- **Screenshot:** `shots/45-pharma-profile.png`

### PH-4 · Should fix · The stock list fits three medicines per screen

- **Seen:** Each stock card is about 170dp tall, so 3–4 fit on a screen. A real shop lists hundreds. There's no filter for out-of-stock, and no sort by oldest update.
- **Fix:** Use compact 64dp rows (name and strength left, switch right, update time under). Add filter chips: “সব · স্টক শেষ · ৭ দিনের পুরনো”. Drop the 🟢/🔴 emoji, since the switch and colour already say it.
- **Where:** `app/(pharmacy)/stock.tsx`.
- **Screenshot:** `shots/42-pharma-stock.png`

### PH-5 · Polish · Pharmacy settings show patient reminders, behind a hidden link

- **Seen:** Settings is reached by a small link under the profile form. It opens SMS medicine reminders, private SMS mode and battery setup, all patient features.
- **Fix:** Show pharmacy settings by role (language, account, partner plan, legal, sign out), and put a gear icon in the Profile header.
- **Where:** `app/settings.tsx`.
- **Screenshot:** `shots/46-pharma-settings.png`

### PH-6 · Polish · The location button shows a state, not an action

- **Seen:** The location row is a button reading “অবস্থান ঠিক করা হয়েছে”. It isn't clear how to change it or where the pin is. Opening hours are free text.
- **Fix:** Show a small map preview or the area name with “বদলান”. Use two time steppers for opening hours so customers see consistent times.
- **Where:** `app/(pharmacy)/profile.tsx`.
- **Screenshot:** `shots/45b-pharma-profile2.png`

---

## Sign-up, sign-in and onboarding (all roles)

Account type, sign-up form validation, emailed code (wrong and right), sign-in, permissions and battery setup.

### SO-1 · Should fix · You can't resend the email code until 10 minutes have passed

- **Seen:** The code screen counts down from 10:00, and resend only appears when the code expires. Emails often land late or in spam, so a user waits 10 minutes or gives up.
- **Fix:** Allow resend after 60 seconds (“আবার পাঠান ০:৪৫”). Keep the 10-minute validity, and add “ইমেইল ঠিকানা বদলান” beside it.
- **Where:** `app/(auth)/otp.tsx`.
- **Screenshot:** `shots/03-otp.png`

### SO-2 · Polish · The code doesn't submit itself on the sixth digit

- **Seen:** After six digits you still have to find and press “যাচাই করুন”. A wrong code clears all six boxes.
- **Fix:** Submit automatically on the last digit. On a wrong code, keep the digits selected so one keystroke replaces them.
- **Where:** `app/(auth)/otp.tsx`, `app/(auth)/member-code.tsx`, `OtpBoxes.tsx`.

### SO-3 · Should fix · Every input announces itself as “Input Field”

- **Seen:** In the DOM, every text input has `aria-label="Input Field"`, set by the gluestack input. `TextField` passes `accessibilityLabel={label}`, but React Native gives `aria-label` priority, so screen readers likely hear “Input Field” for email, password, phone and code alike.
- **Fix:** Pass `aria-label={label}` as well in `TextField`, `PasswordField`, the phone sheet and `OtpBoxes`. Then check once with TalkBack.
- **Where:** `src/components/TextField.tsx:63`, `src/components/ui/input`.
- **Screenshot:** `shots/10-signin.png`

### SO-4 · Polish · Show-password toggles sit under the fields, twice

- **Seen:** Sign-up has two separate “পাসওয়ার্ড দেখান” rows, one under each password field. The email field has an icon inside it and the password fields don't.
- **Fix:** Put one eye icon inside each password field, or one toggle that reveals both. Add “কমপক্ষে ৮ অক্ষর” live feedback (✓ when met).
- **Where:** `src/components/PasswordField.tsx`.
- **Screenshot:** `shots/01-signup.png`

### SO-5 · Polish · On sign-in, “I'm a family member” hides under the button

- **Seen:** The “আমি পরিবারের সদস্য” link sits behind the pinned “সাইন ইন” footer and only shows after scrolling. That's the one path an elderly member needs.
- **Fix:** Keep it in view above the footer, or move it near the top as a secondary button.
- **Where:** `app/(auth)/sign-in.tsx`.

### SO-6 · Polish · Four set-up screens come before anything useful, and skipping notifications gives no warning

- **Seen:** Notifications, camera, microphone, then battery setup, before Home. For a reminders app, “এখন নয়” on notifications goes ahead silently.
- **Fix:** Ask for notifications and battery up front. Ask for camera and mic the first time Scan or Voice opens. If notifications are skipped, explain: “অনুমতি না দিলে ওষুধের সময় ফোনে অ্যালার্ম বাজবে না”.
- **Where:** `app/(auth)/permissions.tsx`.
- **Screenshot:** `shots/05-after-otp.png`

### SO-7 · Should fix · Battery setup promises SMS reminders a free account may not get

- **Seen:** “কোনো ধাপ বাকি থাকলেও এসএমএস রিমাইন্ডার চলবে।” A free account has no phone number yet (it's asked at Premium), so there may be no SMS fallback at all.
- **Fix:** Show the line only when a verified number exists. Otherwise say “এসএমএস রিমাইন্ডার পেতে প্রিমিয়ামে নম্বর যোগ করুন”.
- **Where:** `battery.smsNote` at `bn.ts:676`; `app/battery-setup.tsx:164`.
- **Screenshot:** `shots/08-home-new.png`

---

## Keep these: they work well

Worth protecting while the fixes above go in.

- **Red-flag interrupt** (`shots/26-redflag.png`): Full-screen, one clear 999 action, plain words. Consider a second action: “notify family”.
- **Member phone code** (`shots/36b-member-code.png`): Big digits, one-time use and expiry time all on one sheet. Add a Share button for a parent who lives elsewhere.
- **Destructive steps confirm** (`shots/33c-member-disconnect.png`): Disconnecting a phone explains what happens and needs a second, red tap.
- **Instant stock feedback** (`shots/43c-toggle-off.png`): Toggle, colour and “আপডেট: এইমাত্র” all change at once.
- **Missed-critical alert** (`shots/14-alerts.png`): “আমি দেখছি” and “ফোন করুন” on the card itself. Extend this to the other alert types (FA-14).
- **Bangla-first details** (`shots/12b-skip.png`): Bangla digits and part-of-day times throughout, 56dp targets, and skip reasons rather than a bare skip.

---

## How I tested, and what this doesn't cover

I drove the Expo web build with the in-app mock API, using a phone-sized Chromium window. I went through each journey with real taps and typing, captured screenshots at every step, and checked the source wherever a screen looked wrong.

**Accounts:** `demo@uposhom.app` (admin, Premium), a new free sign-in, a new family sign-up, a new pharmacy sign-up, and a member paired with a code.

**Not covered**

- Not on an Android device: notifications, haptics, swipe-to-take, exact alarms, the camera and TalkBack still need a device pass.
- The mock seeds every new account with medicines, so the true empty states for Home and Stock were not seen.
- Mock rules differ from the server in places (any password signs in), so auth error handling needs a check against the live API.
- SO-3 was measured in the web DOM. Because React Native's `aria-label` wins over `accessibilityLabel`, Android very likely has it too.

Screenshots are from the mock build; names and data are demo seed data.
