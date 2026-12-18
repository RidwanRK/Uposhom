import type { TKey } from '../i18n';

/**
 * The button guide: which button lights up, in which order, and what is said about it. The main guide
 * of each kind of account walks the tabs and the menu on the first open; the others belong to one
 * screen each and show the first time that screen is opened (src/hooks/useGuide.ts).
 *
 * `at` names the button: a <TourTarget id="..."> around the real one. A step whose button is not on
 * screen is left out, so a guide never points at nothing.
 */
export interface GuideStep {
  at: string;
  title: TKey;
  body: TKey;
  /** The tap also does what the button does (opens the tab or the menu), and the guide goes on there. */
  press?: true;
  /** Inside the ☰ panel, a window of its own: drawn by the overlay in it, not the one over the app. */
  inMenu?: true;
}

export const GUIDES = {
  // ---- main guides, one per kind of account
  family: [
    { at: 'top.profile', title: 'topBar.switcher', body: 'guide.home.profile' },
    { at: 'top.language', title: 'guide.titles.language', body: 'guide.home.language' },
    { at: 'top.bell', title: 'topBar.bell', body: 'guide.home.bell' },
    { at: 'home.day', title: 'home.todayTitle', body: 'guide.home.day' },
    { at: 'home.reminders', title: 'home.start.reminders', body: 'guide.home.reminders' },
    { at: 'home.scan', title: 'addMedicine.scan', body: 'guide.home.scan' },
    { at: 'home.type', title: 'addMedicine.type', body: 'guide.home.type' },
    { at: 'home.family', title: 'home.start.family', body: 'guide.home.family' },
    { at: 'home.symptoms', title: 'home.tiles.symptoms', body: 'guide.home.symptoms' },
    { at: 'home.ask', title: 'home.tiles.ask', body: 'guide.home.ask' },
    { at: 'home.orders', title: 'home.tiles.orders', body: 'guide.home.orders' },
    { at: 'home.tip', title: 'tips.today', body: 'guide.home.tip' },
    { at: 'tab.schedule', title: 'tabs.schedule', body: 'guide.schedule.tab', press: true },
    { at: 'schedule.add', title: 'addMedicine.title', body: 'guide.schedule.add' },
    { at: 'schedule.days', title: 'schedule.stripLabel', body: 'guide.schedule.days' },
    { at: 'tab.vault', title: 'tabs.vault', body: 'guide.vault.tab', press: true },
    { at: 'vault.add', title: 'addMedicine.title', body: 'guide.vault.add' },
    { at: 'vault.symptoms', title: 'vault.symptoms', body: 'guide.vault.symptoms' },
    { at: 'vault.sections', title: 'guide.titles.sections', body: 'guide.vault.sections' },
    { at: 'tab.explore', title: 'tabs.explore', body: 'guide.explore.tab', press: true },
    { at: 'explore.orders', title: 'order.myOrders', body: 'guide.explore.orders' },
    { at: 'explore.search', title: 'guide.titles.search', body: 'guide.explore.search' },
    { at: 'top.menu', title: 'menu.title', body: 'guide.menu.open', press: true },
    { at: 'menu.profile', title: 'menu.profile', body: 'guide.menu.profile', inMenu: true },
    { at: 'menu.family', title: 'menu.family', body: 'guide.menu.family', inMenu: true },
    { at: 'menu.orders', title: 'menu.orders', body: 'guide.menu.orders', inMenu: true },
    { at: 'menu.premium', title: 'menu.premium', body: 'guide.menu.premium', inMenu: true },
    { at: 'menu.settings', title: 'menu.settings', body: 'guide.menu.settings', inMenu: true },
    { at: 'menu.guide', title: 'guide.replay', body: 'guide.menu.guide', inMenu: true },
    { at: 'menu.help', title: 'menu.help', body: 'guide.menu.help', inMenu: true },
  ],
  /** A family member's own phone: it reads, and adds or manages nothing. */
  member: [
    { at: 'top.profile', title: 'guide.titles.whose', body: 'guide.home.profileMember' },
    { at: 'top.language', title: 'guide.titles.language', body: 'guide.home.language' },
    { at: 'home.day', title: 'home.todayTitle', body: 'guide.home.day' },
    { at: 'home.reminders', title: 'home.start.reminders', body: 'guide.home.reminders' },
    { at: 'home.tip', title: 'tips.today', body: 'guide.home.tip' },
    { at: 'tab.schedule', title: 'tabs.schedule', body: 'guide.schedule.tab', press: true },
    { at: 'schedule.days', title: 'schedule.stripLabel', body: 'guide.schedule.days' },
    { at: 'tab.vault', title: 'tabs.vault', body: 'guide.vault.tab', press: true },
    { at: 'vault.sections', title: 'guide.titles.sections', body: 'guide.vault.sections' },
    { at: 'tab.explore', title: 'tabs.explore', body: 'guide.explore.tab', press: true },
    { at: 'explore.search', title: 'guide.titles.search', body: 'guide.explore.searchMember' },
    { at: 'top.memberMenu', title: 'member.menu', body: 'guide.menu.member' },
  ],
  pharmacy: [
    { at: 'shop.range', title: 'guide.titles.range', body: 'guide.shop.range' },
    { at: 'shop.sales', title: 'dashboard.heroLabel', body: 'guide.shop.sales' },
    { at: 'shop.numbers', title: 'guide.titles.numbers', body: 'guide.shop.numbers' },
    { at: 'shop.chart', title: 'dashboard.chartTitle', body: 'guide.shop.chart' },
    { at: 'shop.setup', title: 'dashboard.fixSetup', body: 'guide.shop.setup' },
    { at: 'shop.plan', title: 'dashboard.managePlan', body: 'guide.shop.plan' },
    { at: 'tab.orders', title: 'pharmacy.tabs.orders', body: 'guide.shop.ordersTab', press: true },
    { at: 'shop.orderLists', title: 'guide.titles.orderLists', body: 'guide.shop.orderLists' },
    { at: 'tab.stock', title: 'pharmacy.tabs.stock', body: 'guide.shop.stockTab', press: true },
    { at: 'shop.stockSearch', title: 'pharmacy.stockSearch', body: 'guide.shop.stockSearch' },
    { at: 'shop.stockFile', title: 'stockUpload.file', body: 'guide.shop.stockFile' },
    { at: 'shop.stockScan', title: 'stockUpload.scan', body: 'guide.shop.stockScan' },
    {
      at: 'tab.profile',
      title: 'pharmacy.tabs.profile',
      body: 'guide.shop.profileTab',
      press: true,
    },
    { at: 'shop.details', title: 'guide.titles.storeDetails', body: 'guide.shop.details' },
    { at: 'shop.pin', title: 'pharmacy.pin', body: 'guide.shop.pin' },
    { at: 'shop.settings', title: 'settings.title', body: 'guide.shop.settings' },
    { at: 'shop.save', title: 'common.save', body: 'guide.shop.save' },
  ],

  // ---- a screen's own guide, the first time it has something to show
  dose: [
    { at: 'dose.row', title: 'guide.titles.doseRow', body: 'guide.dose.row' },
    { at: 'dose.take', title: 'dose.markTaken', body: 'guide.dose.take' },
  ],
  rx: [
    { at: 'rx.open', title: 'rx.viewSummary', body: 'guide.rx.open' },
    { at: 'rx.active', title: 'rx.switch', body: 'guide.rx.active' },
  ],
  reports: [{ at: 'reports.add', title: 'vault.addReport', body: 'guide.reports.add' }],
  history: [{ at: 'history.filter', title: 'insights.timeline', body: 'guide.history.filter' }],
  compare: [{ at: 'compare.add', title: 'order.add', body: 'guide.compare.add' }],
  cart: [{ at: 'cart.open', title: 'order.checkoutTitle', body: 'guide.cart.open' }],
  scan: [
    { at: 'scan.capture', title: 'scan.capture', body: 'guide.scan.capture' },
    { at: 'scan.gallery', title: 'scan.gallery', body: 'guide.scan.gallery' },
    { at: 'scan.flash', title: 'scan.flash', body: 'guide.scan.flash' },
    { at: 'scan.type', title: 'scan.typeInstead', body: 'guide.scan.type' },
  ],
  confirm: [
    { at: 'confirm.photo', title: 'guide.titles.photo', body: 'guide.confirm.photo' },
    { at: 'confirm.whom', title: 'confirm.forWhom', body: 'guide.confirm.whom' },
    { at: 'confirm.name', title: 'confirm.brand', body: 'guide.confirm.name' },
    { at: 'confirm.pattern', title: 'confirm.pattern', body: 'guide.confirm.pattern' },
    { at: 'confirm.meal', title: 'confirm.meal', body: 'guide.confirm.meal' },
    { at: 'confirm.duration', title: 'confirm.duration', body: 'guide.confirm.duration' },
    { at: 'confirm.critical', title: 'confirm.critical', body: 'guide.confirm.critical' },
    { at: 'confirm.more', title: 'confirm.addMore', body: 'guide.confirm.more' },
    { at: 'confirm.notes', title: 'confirm.notesTitle', body: 'guide.confirm.notes' },
    { at: 'confirm.save', title: 'common.confirm', body: 'guide.confirm.save' },
  ],
  quick: [
    { at: 'quick.name', title: 'confirm.brand', body: 'guide.quick.name' },
    { at: 'quick.save', title: 'quick.save', body: 'guide.quick.save' },
  ],
  voice: [
    { at: 'voice.mic', title: 'guide.titles.mic', body: 'guide.voice.mic' },
    { at: 'voice.ready', title: 'guide.titles.ready', body: 'guide.voice.ready' },
    { at: 'voice.write', title: 'guide.titles.write', body: 'guide.voice.write' },
    { at: 'voice.ask', title: 'voice.ask', body: 'guide.voice.ask' },
  ],
  symptoms: [
    { at: 'symptoms.listen', title: 'symptoms.readAgain', body: 'guide.symptoms.listen' },
    { at: 'symptoms.mic', title: 'guide.titles.mic', body: 'guide.symptoms.mic' },
    { at: 'symptoms.write', title: 'guide.titles.write', body: 'guide.symptoms.write' },
    { at: 'symptoms.send', title: 'symptoms.send', body: 'guide.symptoms.send' },
  ],
  summary: [
    { at: 'summary.range', title: 'doctorSummary.period', body: 'guide.summary.range' },
    { at: 'summary.share', title: 'doctorSummary.share', body: 'guide.summary.share' },
    { at: 'summary.view', title: 'doctorSummary.view', body: 'guide.summary.view' },
  ],
  rxDetail: [{ at: 'rxDetail.more', title: 'rx.summaryShowDetails', body: 'guide.rxDetail.more' }],
  report: [{ at: 'report.explain', title: 'report.explain', body: 'guide.report.explain' }],
  alerts: [
    { at: 'alerts.seen', title: 'alerts.acknowledge', body: 'guide.alerts.seen' },
    { at: 'alerts.call', title: 'common.call', body: 'guide.alerts.call' },
  ],
  circle: [
    { at: 'circle.card', title: 'guide.titles.memberCard', body: 'guide.family.card' },
    { at: 'circle.add', title: 'family.add', body: 'guide.family.add' },
    { at: 'circle.premium', title: 'common.premiumTake', body: 'guide.family.premium' },
  ],
  addMember: [
    {
      at: 'addMember.relation',
      title: 'addDependent.relationship',
      body: 'guide.addMember.relation',
    },
    { at: 'addMember.meals', title: 'addDependent.mealTimes', body: 'guide.addMember.meals' },
    { at: 'addMember.save', title: 'addDependent.save', body: 'guide.addMember.save' },
  ],
  profile: [
    { at: 'profile.details', title: 'guide.titles.details', body: 'guide.profile.details' },
    { at: 'profile.meals', title: 'profile.mealTimes', body: 'guide.profile.meals' },
    { at: 'profile.quiet', title: 'profile.quietHours', body: 'guide.profile.quiet' },
    { at: 'profile.people', title: 'profile.invite', body: 'guide.profile.people' },
    { at: 'profile.visits', title: 'appointments.title', body: 'guide.profile.visits' },
    { at: 'profile.phone', title: 'member.getCode', body: 'guide.profile.phone' },
    { at: 'profile.save', title: 'common.save', body: 'guide.profile.save' },
  ],
  settings: [
    { at: 'settings.style', title: 'settings.reminderType', body: 'guide.settings.style' },
    { at: 'settings.battery', title: 'settings.fixBattery', body: 'guide.settings.battery' },
    { at: 'settings.sms', title: 'settings.sms', body: 'guide.settings.sms' },
    { at: 'settings.discreet', title: 'settings.discreet', body: 'guide.settings.discreet' },
    { at: 'settings.language', title: 'settings.languageLabel', body: 'guide.settings.language' },
    { at: 'settings.largeText', title: 'settings.largeText', body: 'guide.settings.largeText' },
    { at: 'settings.readAloud', title: 'settings.readAloud', body: 'guide.settings.readAloud' },
    { at: 'settings.plan', title: 'settings.plan', body: 'guide.settings.plan' },
    { at: 'settings.signOut', title: 'settings.signOut', body: 'guide.settings.signOut' },
    { at: 'settings.stopSms', title: 'settings.stopSms', body: 'guide.settings.stopSms' },
    { at: 'settings.delete', title: 'settings.deleteAll', body: 'guide.settings.delete' },
  ],
  premium: [
    { at: 'premium.agree', title: 'premium.checkbox', body: 'guide.premium.agree' },
    { at: 'premium.start', title: 'common.premiumTake', body: 'guide.premium.start' },
  ],
  orders: [{ at: 'orders.new', title: 'order.newOrder', body: 'guide.orders.new' }],
  // Apart from the one above, because the list is empty until the first order.
  orderCard: [{ at: 'orders.card', title: 'guide.titles.orderCard', body: 'guide.orders.card' }],
  // One order changes as it moves along, and so do its buttons: a guide for each stage.
  orderSent: [
    { at: 'order.progress', title: 'guide.titles.progress', body: 'guide.order.progress' },
    { at: 'order.call', title: 'order.callStore', body: 'guide.order.call' },
    { at: 'order.cancel', title: 'order.cancel', body: 'guide.order.cancel' },
  ],
  orderPartial: [{ at: 'order.approve', title: 'order.approve', body: 'guide.order.approve' }],
  orderCode: [{ at: 'order.code', title: 'order.codeTitle', body: 'guide.order.code' }],
  orderRetry: [{ at: 'order.retry', title: 'order.tryAnother', body: 'guide.order.retry' }],
  checkout: [
    { at: 'checkout.quantity', title: 'guide.titles.quantity', body: 'guide.checkout.quantity' },
    { at: 'checkout.how', title: 'order.stepHow', body: 'guide.checkout.how' },
    { at: 'checkout.here', title: 'order.useCurrent', body: 'guide.checkout.here' },
    { at: 'checkout.map', title: 'map.title', body: 'guide.checkout.map' },
    {
      at: 'checkout.prescription',
      title: 'order.prescription',
      body: 'guide.checkout.prescription',
    },
    { at: 'checkout.store', title: 'order.stepStore', body: 'guide.checkout.store' },
    { at: 'checkout.place', title: 'order.checkoutTitle', body: 'guide.checkout.place' },
  ],

  // ---- pharmacy screens
  shopStock: [
    { at: 'shopStock.filter', title: 'guide.titles.stockFilter', body: 'guide.shopStock.filter' },
    { at: 'shopStock.toggle', title: 'guide.titles.stockSwitch', body: 'guide.shopStock.toggle' },
  ],
  shopReview: [
    { at: 'shopReview.tick', title: 'guide.titles.tick', body: 'guide.shopReview.tick' },
    { at: 'shopReview.change', title: 'stockUpload.change', body: 'guide.shopReview.change' },
    { at: 'shopReview.more', title: 'stockUpload.scanMore', body: 'guide.shopReview.more' },
    { at: 'shopReview.save', title: 'common.save', body: 'guide.shopReview.save' },
  ],
  shopOrder: [
    { at: 'shopOrder.have', title: 'guide.titles.haveIt', body: 'guide.shopOrder.have' },
    { at: 'shopOrder.accept', title: 'orders.accept', body: 'guide.shopOrder.accept' },
    { at: 'shopOrder.decline', title: 'orders.decline', body: 'guide.shopOrder.decline' },
  ],
  shopSend: [
    { at: 'shopSend.call', title: 'orders.call', body: 'guide.shopSend.call' },
    { at: 'shopSend.map', title: 'orders.openMap', body: 'guide.shopSend.map' },
    { at: 'shopSend.send', title: 'guide.titles.send', body: 'guide.shopSend.send' },
  ],
  shopCode: [
    { at: 'shopCode.code', title: 'orders.enterCode', body: 'guide.shopCode.code' },
    { at: 'shopCode.failed', title: 'orders.failTitle', body: 'guide.shopCode.failed' },
  ],
} as const satisfies Record<string, readonly GuideStep[]>;

export type GuideId = keyof typeof GUIDES;
/** Every button a guide points at. A mistyped id on a <TourTarget> is a compile error. */
export type TourTargetId = (typeof GUIDES)[GuideId][number]['at'];

/** The guides that walk the whole app: they open with a welcome card and end with a closing one. */
export const MAIN_GUIDES = ['family', 'member', 'pharmacy'] as const satisfies readonly GuideId[];
export type MainGuideId = (typeof MAIN_GUIDES)[number];

export const isMainGuide = (id: GuideId): id is MainGuideId =>
  (MAIN_GUIDES as readonly GuideId[]).includes(id);

export function mainGuideFor(role: string | undefined): MainGuideId {
  return role === 'PHARMACY_OWNER' ? 'pharmacy' : role === 'FAMILY_MEMBER' ? 'member' : 'family';
}

export const stepsOf = (id: GuideId): readonly GuideStep[] => GUIDES[id];
