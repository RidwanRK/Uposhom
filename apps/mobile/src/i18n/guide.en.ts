import type { guideBn } from './guide.bn';

type Strings<T> = { readonly [K in keyof T]: T[K] extends string ? string : Strings<T[K]> };

/** English guide strings. Same keys and the same meaning as guide.bn.ts. */
export const guideEn: Strings<typeof guideBn> = {
  replay: 'How to use the app',
  welcomeTitle: 'See what each button does',
  welcomeBody:
    'One button at a time will light up, with a note on what it is for. Tap the lit button to go to the next one. Tapping during the guide changes none of your information.',
  start: 'Start the guide',
  doneTitle: "That's the guide. You're ready",
  doneBody:
    'The first time you open a new screen, its buttons are shown the same way. To see this guide again, open the menu and tap "How to use the app".',
  doneBodyPharmacy:
    'The first time you open a new screen, its buttons are shown the same way. To see this guide again, open Settings and tap "How to use the app".',
  tapNext: 'Tap the lit area to go on',
  tapOpen: 'Tap the lit button to open it',
  tapLast: 'Tap the lit area to finish',
  skip: 'Close the guide',

  titles: {
    whose: 'Whose medicines',
    language: 'Language',
    sections: 'The three parts of the vault',
    search: 'Search for a medicine',
    range: '7 days or 30 days',
    numbers: "Your store's numbers",
    orderLists: 'Three lists of orders',
    storeDetails: 'Store details',
    stockFilter: 'Shorten the list',
    stockSwitch: 'Stock switch',
    doseRow: 'A medicine',
    photo: 'Prescription photo',
    mic: 'Microphone',
    write: 'Text box',
    ready: 'Ready-made questions',
    memberCard: "A member's card",
    details: 'Name, age and allergies',
    quantity: 'How many you need',
    progress: 'Where your order is',
    orderCard: 'One order',
    haveIt: "Have it / Don't have",
    tick: 'Tick box',
    send: 'When the medicines are ready',
  },

  home: {
    profile:
      'Shows whose medicines are on screen. Tap it to switch to someone else in the family, or to add a new member.',
    profileMember: 'Shows whose medicines are on this phone.',
    language: 'Switches the whole app between Bangla and English.',
    bell: 'Missed medicines, refills and doctor visits show up here. A red number means there is something new.',
    day: 'Today\'s medicines appear on this path as circles. Tap a circle to see them and mark "I took it". Orange means take now, green means taken, red means missed, blue means later.',
    scan: 'Take a photo of a prescription and the app reads the medicines. Reminders start only after you check and confirm them.',
    type: 'No prescription? Type the medicine name and when you take it yourself.',
    reminders:
      'Some phones silence reminders to save battery. Fix the settings here so they ring on time.',
    family: 'Add a parent, a child or someone else, and keep their medicines here too.',
    symptoms:
      'Feeling unwell? Say it or type it here. You get advice on which doctor to see and a summary to show them.',
    ask: 'Ask about your medicines by voice or by typing, such as "When is my next medicine?"',
    orders: 'See where the medicines you ordered from a pharmacy are now.',
    tip: 'A short health tip. Swipe left or right for another one.',
  },
  schedule: {
    tab: 'Which medicine on which day, all in one place.',
    days: "Tap a day to see its medicines: the last 7 days and the next 2 weeks. A green dot means all of that day's medicines were taken.",
    add: 'Add a medicine here at any time: scan it, type it in, or save one you just took.',
  },
  vault: {
    tab: 'Prescriptions, lab reports and your health history in one place.',
    add: 'You can add a new prescription or medicine from here too.',
    symptoms: 'You can report a new health problem from here too.',
    sections:
      'Prescription vault: all your medicines. Lab report vault: your reports explained simply. Health history: what happened in which month.',
  },
  explore: {
    tab: 'Find medicines and compare prices.',
    orders: 'Open your past and current orders here.',
    search:
      'Type a medicine name. You see its price and cheaper ones with the same ingredient, and can order from there.',
    searchMember:
      'Type a medicine name. You see its price and cheaper ones with the same ingredient.',
  },
  menu: {
    open: 'Your profile, family, settings and help are in this menu.',
    member: 'Make the text bigger, see this guide again or disconnect this phone, all from here.',
    profile: 'Your name, age, allergies and meal times. Reminders follow these meal times.',
    family: 'Everyone whose medicines you look after. Add a new member here too.',
    orders: 'You can open your medicine orders from the menu too.',
    premium:
      'More members, more scans and more SMS reminders. You see the price before you agree to anything.',
    settings: 'Reminder type, SMS, language, large text, privacy and sign out.',
    guide: 'If you forget something, open this guide again at any time.',
    help: 'How to contact us if you have a problem.',
  },

  dose: {
    row: 'Tap the medicine to be reminded in 15 minutes, or to skip it.',
    take: 'Tap this after you take the medicine. Tapped it by mistake? Tap "Undo" straight away.',
  },
  rx: {
    open: 'See what the prescription says and what each medicine is for, in simple words.',
    active:
      'Switch this off when your doctor changes or stops these medicines. Their reminders will stop.',
  },
  reports: {
    add: 'Pick a photo of a lab report from the gallery. The app shows in simple words which results are normal and which are not.',
  },
  history: {
    filter: 'Pick one to see only symptoms, prescriptions or medicines.',
  },
  compare: {
    add: 'Adds this medicine to your order. Nothing is bought until you send the order.',
  },
  cart: {
    open: 'The medicines you picked are kept here. Tap to choose an address and a store, and send the order.',
  },

  scan: {
    capture:
      'Keep the whole prescription inside the frame, in good light, and tap this round button.',
    gallery: 'Already have a photo? Pick it from your phone.',
    flash: 'Turn this on if there is not enough light.',
    type: 'If you do not want to take a photo, type the medicine names yourself.',
  },
  confirm: {
    photo: 'Pinch with two fingers to zoom in, then compare the photo with the details below.',
    whom: 'First choose who in the family these medicines are for.',
    name: 'Type the medicine name. After a few letters, matching medicines appear below. Pick yours from there.',
    pattern:
      'How many to take, and when. 1+0+1 means one in the morning, none at noon and one at night.',
    meal: 'Choose before food, after food or before sleep. Reminders come to match.',
    duration: 'How many days to take it. Reminders stop by themselves after that.',
    critical:
      'Turn this on only for a medicine that must never be missed. With Premium, your family is told if it is.',
    more: 'If there is more than one medicine, add the next one here.',
    notes: "You can keep the doctor's name, diagnosis, tests or advice here. It is optional.",
    save: 'Tap here once you have checked everything. Reminders start after this.',
  },
  quick: {
    name: 'Type the name of the medicine you just took.',
    save: 'Saves it as taken at this moment. There will be no reminders for it.',
  },
  voice: {
    mic: 'Tap once and say your question. Tap again when you finish.',
    ready: 'Questions people ask often. One tap gives you the answer.',
    write: 'Type here if you prefer not to speak. If the app misheard you, correct it here.',
    ask: 'Tap here when the question is right. The answer is shown and read aloud.',
  },
  symptoms: {
    listen: 'Tap to hear the question again.',
    mic: 'Tap once and say what is wrong. Tap again when you finish.',
    write: 'Type here if you prefer not to speak. If the app misheard you, correct it here.',
    send: 'Send it when the text is right. A few short questions follow, and you can skip any of them.',
  },
  summary: {
    range: 'Choose how many days of symptoms to put together.',
    share: 'Send the summary as a PDF by WhatsApp, email or another app.',
    view: 'Open or print the PDF to show your doctor.',
  },
  rxDetail: {
    more: 'Tap to see what the medicine is for, what to eat and what to be careful about.',
  },
  report: {
    explain: 'Tap to read what this test result means, in simple words.',
  },
  alerts: {
    seen: 'Tap to say you are dealing with it. The second caregiver is then not alerted.',
    call: 'Phone the person who missed their medicine.',
  },

  family: {
    card: "See here whether this member's medicines are being taken. Tap to open their profile.",
    add: 'Add a new member with their name, age and meal times.',
    premium: 'The free plan has no room for another member. Adding more needs Premium.',
  },
  addMember: {
    relation: 'Choose how this person is related to you.',
    meals: 'Set when they eat. Their medicine reminders follow these times.',
    save: 'Tap when everything is right. You can then add their medicines.',
  },
  profile: {
    details: 'Write down any allergies. The app reminds you of them when you add a new medicine.',
    meals: 'Set the meal times. Medicine reminders follow these times.',
    quiet: 'No non-urgent SMS or sounds come during this time.',
    people:
      'If someone else should see or look after this profile, add them with their phone number.',
    visits: 'Write down doctor visits. You are reminded the day before.',
    phone: "Get a code here to use the app on this member's own phone.",
    save: 'Tap here after changing anything, or the change is not kept.',
  },
  settings: {
    style: 'An alarm rings until you answer it. A notification only shows a message.',
    battery: 'Tap here if reminders come late or do not ring.',
    sms: 'Choose whether reminders also come by SMS.',
    discreet: 'When on, the SMS does not name the medicine, so nobody else can tell.',
    language: 'Choose Bangla or English for the app.',
    largeText: 'Turn this on if the text is hard to read. All text in the app gets bigger.',
    readAloud: 'Reads each question out loud when you report symptoms.',
    plan: 'See your plan here, and start or cancel it.',
    signOut: 'Leaves the account on this phone. Your account information stays.',
    stopSms: 'Stops all SMS and also cancels Premium if you have it. You are asked first.',
    delete: 'Deletes everything in your account for good. You are asked first.',
  },
  premium: {
    agree: 'Read the price and terms above, and tick here if you agree.',
    start:
      'Asks for your number and sends a code to it. You are not charged before you confirm the code.',
  },

  orders: {
    new: 'Find medicines and start a new order.',
    card: "Tap to see where the order is, the store's number and the medicines in it.",
  },
  order: {
    progress: 'The green ticks show how far your order has got.',
    call: 'Phone the store if you have a question.',
    cancel: 'You can cancel the order here until the medicines are sent.',
    approve: 'The store does not have every medicine. Tap here to take what it has.',
    code: 'Tell the store this code after you have the medicines in hand, not before.',
    retry: 'Sends the same order to another store, without searching again.',
  },
  checkout: {
    quantity: 'Tap plus or minus to set the number.',
    how: 'Choose home delivery, or pick the medicines up at the store yourself.',
    here: 'Tap to use the place where you are now.',
    map: 'To get them somewhere else, show the place on the map.',
    prescription: "If you like, let the store see your prescription's medicine list.",
    store: 'Tap the store you want. The total price and the distance are shown.',
    place: 'Tap here when everything is right. You pay when you get the medicines.',
  },

  shop: {
    range: 'Choose the numbers for the last 7 days or the last 30 days.',
    sales: 'Your total sales through Uposhom.',
    numbers: 'How many people saw your store, how many orders came and how fast you replied.',
    chart: "Orders for each day. Tap a day to see that day's numbers.",
    setup: 'See which store details are missing, and fill them in from here.',
    plan: 'Tap to see what partners get and what it costs.',
    ordersTab: 'Customer orders arrive here. A number shows how many are waiting for your reply.',
    orderLists:
      'New: waiting for your reply. In progress: being prepared or sent. Done: past orders.',
    stockTab: 'The list of medicines your store has.',
    stockSearch: 'Type a medicine name to find it. If it is not in your list, tap "Add".',
    stockFile: 'Add many medicines at once with an Excel or CSV file.',
    stockScan:
      'Take a photo of an invoice, a memo or a handwritten list, and the app reads the medicines.',
    profileTab: 'What customers see about your store.',
    details: 'Enter the name, address, phone and opening hours. Customers call this number.',
    pin: 'Show your store on the map, or nearby customers will not find you.',
    save: 'Tap here after changing anything.',
    settings: 'Language, large text, your plan, help and sign out.',
  },
  shopStock: {
    filter: 'Choose to see everything, only what is in stock, or only what is out of stock.',
    toggle:
      'Switch it off when the medicine runs out and on when it is back. Customers see it straight away.',
  },
  shopReview: {
    tick: 'Only ticked medicines are added to your stock. Remove the tick from any you do not want.',
    change: 'If the wrong medicine was matched, tap here and pick the right one.',
    save: 'Tap here when you have checked them all. They are added to your stock together.',
    more: 'If the list has more pages, add the next photo.',
  },
  shopOrder: {
    have: 'Tap "Don\'t have" for a medicine your store lacks. You can still take the order with the rest.',
    accept: 'Tap to take the order. Reply before the time runs out.',
    decline: 'If you cannot take the order, tap here and say why.',
  },
  shopSend: {
    call: 'Phone the customer to check the address or the time.',
    map: "Open the customer's address on the map for directions.",
    send: 'Tap here once the medicines are sent or packed. The customer is told.',
  },
  shopCode: {
    code: "When you hand over the medicines, ask for the customer's code and enter it here. That completes the order.",
    failed: 'If you cannot reach the customer, or they do not take it, report it here.',
  },
};
