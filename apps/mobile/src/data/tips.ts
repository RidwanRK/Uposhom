/**
 * Health advice for the Home "Today's tip" carousel. General lifestyle and medicine-safety tips
 * only: never a diagnosis, never a dose. Bundled so the carousel works offline. Each tip has a
 * short title and a body, in Bangla and English.
 */
export interface Tip {
  id: string;
  /** Bangla title. */
  title: string;
  /** Bangla body. */
  text: string;
  /** English title. */
  titleEn: string;
  /** English body. */
  textEn: string;
}

export const TIPS: Tip[] = [
  {
    id: 'fiber_foods',
    title: 'আঁশযুক্ত খাবার বেছে নিন',
    text: 'শাকসবজি, ফলমূল ও গোটা শস্য হজম ভালো রাখতে সাহায্য করে।',
    titleEn: 'Choose Fiber-Rich Foods',
    textEn: 'Vegetables, fruits, and whole grains support healthy digestion.',
  },
  {
    id: 'screen_break',
    title: 'স্ক্রিন থেকে বিরতি নিন',
    text: '২০-২০-২০ নিয়ম মেনে চলুন, এতে স্ক্রিনের কারণে চোখের ক্লান্তি কমে।',
    titleEn: 'Take a Screen Break',
    textEn: 'Follow the 20-20-20 rule to help reduce digital eye strain.',
  },
  {
    id: 'sunlight',
    title: 'কিছুটা রোদে যান',
    text: 'দিনের আলো শরীরের স্বাভাবিক ঘুম-জাগরণের চক্র ঠিক রাখতে সাহায্য করে।',
    titleEn: 'Get Some Sunlight',
    textEn: "Daylight exposure helps regulate your body's natural sleep-wake cycle.",
  },
  {
    id: 'antibiotic_viral',
    title: 'অ্যান্টিবায়োটিকে সতর্ক থাকুন',
    text: 'সর্দি-কাশি বা ফ্লুর মতো ভাইরাসজনিত সংক্রমণে অ্যান্টিবায়োটিক কাজ করে না। শুধু ডাক্তার দিলে তবেই খান।',
    titleEn: 'Antibiotics Need Attention',
    textEn:
      "Antibiotics don't work against viral infections like colds and flu. Use them only when prescribed.",
  },
  {
    id: 'no_double_dose',
    title: 'ডোজ দ্বিগুণ করবেন না',
    text: 'একবার ওষুধ খেতে ভুলে গেলে পরের বার নিজে থেকে দ্বিগুণ খাওয়া ঠিক নয়।',
    titleEn: "Don't Double Your Dose",
    textEn: "Missing a dose doesn't mean you should automatically take twice as much next time.",
  },
  {
    id: 'eat_rainbow',
    title: 'নানা রঙের খাবার খান',
    text: 'বিভিন্ন রঙের ফল ও সবজি থেকে নানা রকম ভিটামিন, খনিজ ও অ্যান্টিঅক্সিডেন্ট পাওয়া যায়।',
    titleEn: 'Eat the Rainbow',
    textEn:
      'Different colored fruits and vegetables provide different vitamins, minerals, and antioxidants.',
  },
  {
    id: 'move_more',
    title: 'বেশি নড়াচড়া করুন, কম বসে থাকুন',
    text: 'নিয়মিত শারীরিক পরিশ্রম হৃদযন্ত্র ভালো রাখে, পেশি মজবুত করে এবং মন ভালো রাখে।',
    titleEn: 'Move More, Sit Less',
    textEn:
      'Regular physical activity supports heart health, strengthens muscles, and improves mood.',
  },
  {
    id: 'deep_breath',
    title: 'গভীর শ্বাস নিন',
    text: 'ধীরে ধীরে শ্বাস নেওয়ার ব্যায়াম দুশ্চিন্তার সময় শান্ত হতে সাহায্য করে।',
    titleEn: 'Take a Deep Breath',
    textEn: 'Slow breathing exercises can help you relax during stressful moments.',
  },
  {
    id: 'sleep',
    title: 'ঘুমই আপনার শক্তি',
    text: 'শরীর ও মন ভালো রাখতে প্রাপ্তবয়স্কদের সাধারণত ৭–৯ ঘণ্টা ঘুম দরকার।',
    titleEn: 'Sleep Is Your Superpower',
    textEn: 'Adults generally need 7–9 hours of sleep for good physical and mental health.',
  },
  {
    id: 'paracetamol',
    title: 'সব ধরনের ব্যথায় কি প্যারাসিটামল খাওয়া যায়?',
    text: 'প্যারাসিটামল ব্যথা ও জ্বরে কাজে আসে, তবে সব সমস্যার জন্য উপযুক্ত নয়। বেশি খেলে লিভারের মারাত্মক ক্ষতি হতে পারে।',
    titleEn: 'Can You Take Paracetamol for Every Type of Pain?',
    textEn:
      "Paracetamol can help with pain and fever, but it isn't suitable for every condition. Taking too much can cause serious liver damage.",
  },
  {
    id: 'dengue_days',
    title: 'ডেঙ্গু: জ্বরের পরের প্রথম কয়েক দিন কেন গুরুত্বপূর্ণ',
    text: 'জ্বর কমতে শুরু করলেই বিপদের লক্ষণ দেখা দিতে পারে। পেটে তীব্র ব্যথা, বারবার বমি, রক্তপাত বা অস্বাভাবিক দুর্বলতা হলে দ্রুত চিকিৎসকের কাছে যান।',
    titleEn: 'Dengue: Why the First Few Days After Fever Matter',
    textEn:
      'Warning signs can appear as the fever starts to subside. Severe abdominal pain, persistent vomiting, bleeding, or unusual weakness require urgent medical assessment.',
  },
  {
    id: 'antibiotic_resistance',
    title: 'অ্যান্টিবায়োটিক রেজিস্ট্যান্স: জনস্বাস্থ্যের বাড়তে থাকা হুমকি',
    text: 'অপ্রয়োজনে অ্যান্টিবায়োটিক খেলে ব্যাকটেরিয়াজনিত সংক্রমণের চিকিৎসা কঠিন হয়ে যায়। আগের বেঁচে যাওয়া অ্যান্টিবায়োটিক কখনো খাবেন না, আর চিকিৎসকের পরামর্শ ছাড়া কিনবেন না।',
    titleEn: 'Antibiotic Resistance: A Growing Public Health Threat',
    textEn:
      'Unnecessary antibiotic use makes bacterial infections harder to treat. Never use leftover antibiotics or purchase them without appropriate medical guidance.',
  },
  {
    id: 'stroke_fast',
    title: 'স্ট্রোক: মনে রাখুন FAST',
    text: 'Face – মুখ বেঁকে যাওয়া, Arm – হাত দুর্বল হওয়া, Speech – কথা জড়িয়ে যাওয়া, Time – দ্রুত জরুরি সেবায় ফোন করুন। লক্ষণ চলে যাওয়ার অপেক্ষা কখনো করবেন না।',
    titleEn: 'Stroke: Remember FAST',
    textEn:
      'Face drooping, Arm weakness, Speech difficulty, Time to call emergency services. Never wait for symptoms to disappear.',
  },
  {
    id: 'burn_no_ice',
    title: 'পোড়া জায়গায় সরাসরি বরফ কেন দেবেন না',
    text: 'বরফ ত্বকের টিস্যুর আরও ক্ষতি করতে পারে। আগুন বা গরমে পোড়া জায়গা ২০ মিনিট ঠান্ডা চলমান পানির নিচে রাখুন এবং প্রয়োজনীয় চিকিৎসা নিন।',
    titleEn: 'Why You Should Never Put Ice Directly on a Burn',
    textEn:
      'Ice can cause additional tissue damage. Cool a thermal burn under cool running water for 20 minutes and seek appropriate medical care.',
  },
  {
    id: 'no_crush',
    title: 'সব ট্যাবলেট গুঁড়ো করবেন না',
    text: 'কিছু ট্যাবলেটে বিশেষ আবরণ থাকে বা সেগুলো ধীরে ধীরে ওষুধ ছাড়ে। গুঁড়ো করলে শরীরে ওষুধ শোষণের ধরন বদলে যেতে পারে এবং ক্ষতি হতে পারে।',
    titleEn: "Why You Shouldn't Crush Every Tablet",
    textEn:
      'Some tablets have special coatings or slow-release mechanisms. Crushing them can change how the medicine is absorbed and potentially cause harm.',
  },
  {
    id: 'dengue_again',
    title: 'ডেঙ্গু কি একাধিকবার হতে পারে?',
    text: 'হ্যাঁ! এক ধরনের ডেঙ্গু ভাইরাসে আক্রান্ত হলে অন্য ধরনগুলোর বিরুদ্ধে পুরো সুরক্ষা তৈরি হয় না। পরের বারের সংক্রমণ কখনো কখনো আরও গুরুতর হতে পারে।',
    titleEn: 'Can Dengue Happen More Than Once?',
    textEn:
      'Yes! Infection with one dengue virus type does not provide complete protection against the other types. A subsequent infection can sometimes be more severe.',
  },
  {
    id: 'silent_diabetes',
    title: 'অসুস্থ না লাগলেও কি ডায়াবেটিস থাকতে পারে?',
    text: 'টাইপ ২ ডায়াবেটিস স্পষ্ট কোনো লক্ষণ ছাড়াই ধীরে ধীরে হতে পারে। রোগ নির্ণয়ের জন্য রক্তে গ্লুকোজ পরীক্ষা জরুরি।',
    titleEn: 'Can You Have Diabetes Without Feeling Sick?',
    textEn:
      'Type 2 diabetes can develop gradually without obvious symptoms. Blood glucose testing is important for diagnosis.',
  },
  {
    id: 'gut_ecosystem',
    title: 'আপনার পেটে আছে নিজস্ব এক জগৎ',
    text: 'পরিপাকতন্ত্রে লক্ষ কোটি অণুজীব থাকে, যারা হজম ও রোগ প্রতিরোধে ভূমিকা রাখে। খাবারের আঁশ এই উপকারী অণুজীবদের ভালো রাখতে সাহায্য করে।',
    titleEn: 'Your Gut Has Its Own Ecosystem',
    textEn:
      'Your digestive system contains trillions of microorganisms that play a role in digestion and immune function. Dietary fiber helps support a healthy gut microbiome.',
  },
  {
    id: 'pesticide_wash',
    title: 'সবজিতে কীটনাশকের অবশিষ্টাংশ',
    text: 'রান্নার আগে পরিষ্কার চলমান পানিতে সবজি ভালো করে ধুয়ে নিন। ধুলে ময়লা ও উপরিভাগের কিছু অবশিষ্টাংশ দূর হয়, তবে সব কীটনাশক দূর হয় না।',
    titleEn: 'Pesticide Residues on Vegetables',
    textEn:
      'Wash vegetables thoroughly under clean running water before preparation. Washing helps remove dirt and some surface residues, though it cannot remove all pesticide residues.',
  },
  {
    id: 'blue_light',
    title: 'ঘুমানোর আগে নীল আলো নিয়ে এত কথা কেন?',
    text: 'রাতে উজ্জ্বল স্ক্রিন ঘুমের সময় ও সজাগ ভাবকে এলোমেলো করে দিতে পারে। ঘুমানোর আগে স্ক্রিন কম দেখলে ঘুমের অভ্যাস ভালো হতে পারে।',
    titleEn: 'Why Does Blue Light Get So Much Attention Before Bed?',
    textEn:
      'Bright screens at night can interfere with sleep timing and alertness. Reducing screen exposure before bedtime may help improve sleep routines.',
  },
];
