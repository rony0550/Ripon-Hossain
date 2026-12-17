export type UiLang = 'en' | 'bn';

export interface UiStrings {
  nav: {
    overview: string;
    orders: string;
    simulator: string;
    inbox: string;
    agent: string;
    knowledge: string;
    connect: string;
    exportJson: string;
    signOut: string;
    owner: string;
    selfHosted: string;
    testAgent: string;
  };
  overview: {
    openConversations: string;
    aiHandled: string;
    knowledgeEntries: string;
    avgReplyTime: string;
    openSimulator: string;
    totalThreads: string;
    autoReplyActive: string;
    totalSaved: string;
    basedOnLogs: string;
    workspaceSubtitle: string;
    deploymentReadiness: string;
    connectGuide: string;
    activeConfig: string;
    whiteLabelProfile: string;
    recentConversations: string;
    viewAll: string;
    customize: string;
    trainFaq: string;
  };
  connect: {
    title: string;
    subtitle: string;
    vaultTitle: string;
    vaultSubtitle: string;
    vaultEncryptedNote: string;
    accessTokenLabel: string;
    accessTokenPlaceholder: string;
    phoneNumberIdLabel: string;
    phoneNumberIdPlaceholder: string;
    verifyTokenLabel: string;
    verifyTokenPlaceholder: string;
    apiVersionLabel: string;
    saveCredentials: string;
    saving: string;
    clearCredentials: string;
    savedBadge: string;
    notConfigured: string;
    ownerOnlyNote: string;
    webhookTitle: string;
    webhookSubtitle: string;
    copyUrl: string;
    copied: string;
    step1Title: string;
    step1Desc: string;
    step2Title: string;
    step2Desc: string;
    step3Title: string;
    step3Desc: string;
    envTitle: string;
    envSubtitle: string;
    copyEnv: string;
    copiedEnv: string;
    detected: string;
    notSet: string;
    savedInVault: string;
    bundleTitle: string;
    bundleSubtitle: string;
    exportBtn: string;
    importBtn: string;
    resetBtn: string;
  };
  auth: {
    checking: string;
    signInTitle: string;
    signInDesc: string;
    continueGoogle: string;
    signingIn: string;
    restrictedTitle: string;
    revokedTitle: string;
    unverifiedTitle: string;
    restrictedDesc: string;
    revokedDesc: string;
    unverifiedDesc: string;
    switchAccount: string;
  };
}

export const UI_STRINGS: Record<UiLang, UiStrings> = {
  en: {
    nav: {
      overview: 'Overview',
      orders: 'Orders',
      simulator: 'Live Simulator',
      inbox: 'Inbox',
      agent: 'Agent Studio',
      knowledge: 'Knowledge Base',
      connect: 'Connect & Export',
      exportJson: 'Export Config JSON',
      signOut: 'Sign out',
      owner: 'Owner',
      selfHosted: 'Self-hosted workspace',
      testAgent: 'Test Agent',
    },
    overview: {
      openConversations: 'Open conversations',
      aiHandled: 'AI-handled threads',
      knowledgeEntries: 'Knowledge entries',
      avgReplyTime: 'Avg. sample reply time',
      openSimulator: 'Open Live Simulator',
      totalThreads: 'total threads',
      autoReplyActive: 'Auto-reply active',
      totalSaved: 'total saved',
      basedOnLogs: 'Based on thread logs',
      workspaceSubtitle:
        'Customize your agent, test real multi-turn replies in English or Bengali, and export or deploy to any environment with Meta Cloud API.',
      deploymentReadiness: 'Deployment readiness',
      connectGuide: 'Connect guide',
      activeConfig: 'Active configuration',
      whiteLabelProfile: 'White-label agent profile',
      recentConversations: 'Recent conversations',
      viewAll: 'View all',
      customize: 'Customize',
      trainFaq: 'Train FAQ',
    },
    connect: {
      title: 'Connect & Export',
      subtitle:
        'Save your WhatsApp Cloud API credentials securely inside your website (encrypted before storing in Firestore), or export your customized configuration JSON.',
      vaultTitle: 'Encrypted WhatsApp credentials',
      vaultSubtitle:
        'Paste your Meta Cloud API details here so you do not have to edit hosting environment variables manually.',
      vaultEncryptedNote:
        'Tokens are encrypted on the server with AES-256-GCM before saving to Firestore. Plaintext values are never returned to the browser.',
      accessTokenLabel: 'WhatsApp Access Token',
      accessTokenPlaceholder: 'Paste Meta permanent access token...',
      phoneNumberIdLabel: 'WhatsApp Phone Number ID',
      phoneNumberIdPlaceholder: 'e.g., 102938475612345',
      verifyTokenLabel: 'Webhook Verify Token',
      verifyTokenPlaceholder: 'Choose a strong secret verify token...',
      apiVersionLabel: 'Graph API Version',
      saveCredentials: 'Encrypt & save credentials',
      saving: 'Encrypting & saving...',
      clearCredentials: 'Clear saved credentials',
      savedBadge: 'Encrypted & saved',
      notConfigured: 'Not saved yet',
      ownerOnlyNote:
        'Only the workspace owner can view status or update encrypted WhatsApp credentials.',
      webhookTitle: 'Webhook endpoint',
      webhookSubtitle:
        'Paste this callback URL into Meta Developer Console under WhatsApp → Configuration → Webhook.',
      copyUrl: 'Copy URL',
      copied: 'Copied',
      step1Title: '1. Save your credentials',
      step1Desc:
        'Use the encrypted vault above (or set env variables in your host) with your Meta access token, phone number ID, and verify token.',
      step2Title: '2. Subscribe to messages',
      step2Desc:
        'In Meta App Dashboard, verify the callback URL using your verify token and subscribe to the messages webhook field.',
      step3Title: '3. Go live',
      step3Desc:
        'Incoming WhatsApp text messages trigger AI replies automatically and respond through the Meta Graph API.',
      envTitle: 'Environment & vault status',
      envSubtitle:
        'GEMINI_API_KEY stays strictly in server environment variables. WhatsApp credentials can be stored either in the encrypted vault above or as host env variables.',
      copyEnv: 'Copy .env template',
      copiedEnv: 'Copied .env',
      detected: 'Server env',
      notSet: 'Not set',
      savedInVault: 'Saved in vault',
      bundleTitle: 'Portable configuration bundle',
      bundleSubtitle:
        'Export your branding, system prompt, quick prompts, and knowledge base as JSON to back up or move to another deployment.',
      exportBtn: 'Export JSON config',
      importBtn: 'Import JSON config',
      resetBtn: 'Reset to defaults',
    },
    auth: {
      checking: 'Checking workspace access...',
      signInTitle: 'Sign in to',
      signInDesc:
        'Private WhatsApp AI Agent workspace. Access is restricted to the owner and invited team workers.',
      continueGoogle: 'Continue with Google',
      signingIn: 'Signing in...',
      restrictedTitle: 'Access restricted',
      revokedTitle: 'Access revoked',
      unverifiedTitle: 'Email not verified',
      restrictedDesc:
        'Only the workspace owner or an invited worker can sign in to this dashboard.',
      revokedDesc:
        'Your worker access has been paused or revoked by the workspace owner.',
      unverifiedDesc:
        'Please use a verified Google account to access this workspace.',
      switchAccount: 'Switch account',
    },
  },
  bn: {
    nav: {
      overview: 'ওভারভিউ',
      orders: 'অর্ডারসমূহ',
      simulator: 'লাইভ সিমুলেটর',
      inbox: 'ইনবক্স',
      agent: 'এজেন্ট স্টুডিও',
      knowledge: 'নলেজ বেস',
      connect: 'কানেক্ট ও এক্সপোর্ট',
      exportJson: 'JSON কনফিগ এক্সপোর্ট',
      signOut: 'লগআউট',
      owner: 'ওনার',
      selfHosted: 'সেলফ-হোস্টেড ওয়ার্কস্পেস',
      testAgent: 'টেস্ট এজেন্ট',
    },
    overview: {
      openConversations: 'চলমান কথোপকথন',
      aiHandled: 'AI পরিচালিত চ্যাট',
      knowledgeEntries: 'নলেজ এন্ট্রি',
      avgReplyTime: 'গড় রিপ্লাই সময়',
      openSimulator: 'লাইভ সিমুলেটর খুলুন',
      totalThreads: 'টি মোট চ্যাট',
      autoReplyActive: 'অটো-রিপ্লাই চালু',
      totalSaved: 'টি সংরক্ষিত',
      basedOnLogs: 'চ্যাট লগ অনুযায়ী',
      workspaceSubtitle:
        'আপনার এজেন্ট কাস্টমাইজ করুন, বাংলা ও ইংরেজিতে লাইভ রিপ্লাই টেস্ট করুন এবং Meta Cloud API-এর মাধ্যমে যেকোনো সার্ভারে রান করুন।',
      deploymentReadiness: 'ডিপ্লয়মেন্ট প্রস্তুতি',
      connectGuide: 'সেটআপ গাইড',
      activeConfig: 'সক্রিয় কনফিগারেশন',
      whiteLabelProfile: 'হোয়াইট-লেবেল এজেন্ট প্রোফাইল',
      recentConversations: 'সাম্প্রতিক কথোপকথন',
      viewAll: 'সব দেখুন',
      customize: 'কাস্টমাইজ',
      trainFaq: 'FAQ যুক্ত করুন',
    },
    connect: {
      title: 'কানেক্ট ও এক্সপোর্ট',
      subtitle:
        'আপনার হোয়াটসঅ্যাপ Cloud API তথ্য সরাসরি এই ওয়েবসাইটেই এনক্রিপ্ট করে সেভ করুন—হোস্টিং এনভায়রনমেন্টে আলাদাভাবে সেট করার প্রয়োজন নেই।',
      vaultTitle: 'এনক্রিপ্টেড হোয়াটসঅ্যাপ তথ্য',
      vaultSubtitle:
        'Meta থেকে পাওয়া Access Token, Phone Number ID ও Verify Token এখানে পেস্ট করে সংরক্ষণ করুন।',
      vaultEncryptedNote:
        'টোকেনগুলো Firestore-এ সংরক্ষণের আগে সার্ভারে AES-256-GCM দিয়ে এনক্রিপ্ট করা হয়। আসল টোকেন কখনোই ব্রাউজারে ফেরত পাঠানো হয় না।',
      accessTokenLabel: 'হোয়াটসঅ্যাপ Access Token',
      accessTokenPlaceholder: 'Meta পার্মানেন্ট Access Token পেস্ট করুন...',
      phoneNumberIdLabel: 'হোয়াটসঅ্যাপ Phone Number ID',
      phoneNumberIdPlaceholder: 'যেমন: 102938475612345',
      verifyTokenLabel: 'Webhook Verify Token',
      verifyTokenPlaceholder: 'একটি শক্তিশালী সিক্রেট Verify Token লিখুন...',
      apiVersionLabel: 'Graph API ভার্সন',
      saveCredentials: 'এনক্রিপ্ট করে সেভ করুন',
      saving: 'এনক্রিপ্ট ও সেভ হচ্ছে...',
      clearCredentials: 'সেভ করা তথ্য মুছুন',
      savedBadge: 'এনক্রিপ্ট হয়ে সেভ আছে',
      notConfigured: 'এখনো সেভ করা হয়নি',
      ownerOnlyNote:
        'শুধুমাত্র ওয়ার্কস্পেস ওনারই এনক্রিপ্টেড হোয়াটসঅ্যাপ তথ্য দেখতে বা পরিবর্তন করতে পারবেন।',
      webhookTitle: 'ওয়েবহুক এন্ডপয়েন্ট',
      webhookSubtitle:
        'Meta Developer Console-এ WhatsApp → Configuration → Webhook অংশে এই URL-টি পেস্ট করুন।',
      copyUrl: 'URL কপি করুন',
      copied: 'কপি হয়েছে',
      step1Title: '১. তথ্য সংরক্ষণ করুন',
      step1Desc:
        'উপরের এনক্রিপ্টেড ভল্টে (অথবা হোস্টিং env ভ্যারিয়েবলে) আপনার Meta Access Token, Phone Number ID ও Verify Token সেভ করুন।',
      step2Title: '২. মেসেজে সাবস্ক্রাইব করুন',
      step2Desc:
        'Meta App Dashboard-এ Verify Token দিয়ে কলব্যাক URL ভেরিফাই করুন এবং messages ফিল্ডে সাবস্ক্রাইব করুন।',
      step3Title: '৩. লাইভ চালু করুন',
      step3Desc:
        'হোয়াটসঅ্যাপে আসা টেক্সট মেসেজে এআই এজেন্ট স্বয়ংক্রিয়ভাবে Meta Graph API দিয়ে উত্তর পাঠাবে।',
      envTitle: 'এনভায়রনমেন্ট ও ভল্ট স্ট্যাটাস',
      envSubtitle:
        'GEMINI_API_KEY নিরাপদভাবে সার্ভারেই থাকে। হোয়াটসঅ্যাপ তথ্য উপরের এনক্রিপ্টেড ভল্ট অথবা সার্ভার env ভ্যারিয়েবল—যেকোনো একটিতে রাখলেই হবে।',
      copyEnv: '.env টেমপ্লেট কপি করুন',
      copiedEnv: '.env কপি হয়েছে',
      detected: 'সার্ভার env',
      notSet: 'সেট নেই',
      savedInVault: 'ভল্টে সেভ আছে',
      bundleTitle: 'পোর্টেবল কনফিগারেশন বান্ডেল',
      bundleSubtitle:
        'আপনার ব্র্যান্ডিং, সিস্টেম প্রম্পট, কুইক প্রম্পট ও নলেজ বেস JSON হিসেবে ডাউনলোড বা ইমপোর্ট করুন।',
      exportBtn: 'JSON কনফিগ এক্সপোর্ট',
      importBtn: 'JSON কনফিগ ইমপোর্ট',
      resetBtn: 'ডিফল্টে রিসেট',
    },
    auth: {
      checking: 'ওয়ার্কস্পেস অ্যাক্সেস যাচাই করা হচ্ছে...',
      signInTitle: 'লগইন করুন —',
      signInDesc:
        'এটি একটি প্রাইভেট হোয়াটসঅ্যাপ এআই এজেন্ট ওয়ার্কস্পেস। শুধুমাত্র ওনার ও ইনভাইট করা ওয়ার্কাররাই প্রবেশ করতে পারবেন।',
      continueGoogle: 'Google দিয়ে লগইন করুন',
      signingIn: 'লগইন হচ্ছে...',
      restrictedTitle: 'অ্যাক্সেস সীমিত',
      revokedTitle: 'অ্যাক্সেস বাতিল করা হয়েছে',
      unverifiedTitle: 'ইমেইল ভেরিফায়েড নয়',
      restrictedDesc:
        'শুধুমাত্র ওয়ার্কস্পেস ওনার অথবা ইনভাইট করা ওয়ার্কাররাই এখানে লগইন করতে পারবেন।',
      revokedDesc:
        'ওনার আপনার ওয়ার্কার অ্যাক্সেস সাময়িকভাবে বন্ধ বা বাতিল করেছেন।',
      unverifiedDesc:
        'অনুগ্রহ করে একটি ভেরিফায়েড Google অ্যাকাউন্ট ব্যবহার করে লগইন করুন।',
      switchAccount: 'অ্যাকাউন্ট পরিবর্তন করুন',
    },
  },
};
