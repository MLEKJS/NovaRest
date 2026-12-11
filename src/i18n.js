const translations = {
  ar: {
    brand: 'نوفا',
    brandFull: 'نوفا POS',
    brandSubtitle: 'إدارة المطعم والمخزون',
    loginTitle: 'تسجيل الدخول',
    loginSubtitle: 'مرحباً بك في نظام نوفا لإدارة المطاعم',
    username: 'اسم المستخدم',
    password: 'كلمة المرور',
    loginBtn: 'دخول',
    loggingIn: 'جاري الدخول...',
    loginError: 'اسم المستخدم أو كلمة المرور غير صحيحة',
    loginRequired: 'يرجى إدخال اسم المستخدم وكلمة المرور',
    logout: 'تسجيل الخروج',
    language: 'اللغة',
    arabic: 'العربية',
    english: 'English',
    quickPos: 'شاشة الكاشير السريعة',
    systemFooter: 'نظام متكامل • SQLite + React',
    loading: 'جاري التحميل...',
    nav: {
      dashboard: 'لوحة التحكم',
      pos: 'نقطة البيع (الكاشير)',
      orders: 'الفواتير والمرتجعات',
      purchases: 'المشتريات والموردين',
      inventory: 'إدارة المخزون والهالك',
      stocktake: 'الجرد والتسويات',
      recipes: 'الوصفات وتكلفة الوجبات',
      finance: 'التكلفة والأرباح والتقارير',
      settings: 'إدارة البيانات والإعدادات',
      users: 'المستخدمون والصلاحيات'
    },
    permLevels: {
      none: 'لا وصول',
      view: 'عرض فقط',
      edit: 'عرض وتعديل'
    },
    noAccess: 'ليس لديك صلاحية للوصول إلى هذه الشاشة',

    orderTypes: {
      dine_in: 'صالة / طاولة',
      takeaway: 'تيك أواي',
      delivery: 'دليفري'
    },
    orderStatus: {
      open: 'مفتوح',
      completed: 'مكتمل',
      cancelled: 'ملغى',
      refunded: 'مرتجع كلي',
      partially_refunded: 'مرتجع جزئي'
    },
    paymentMethods: {
      cash: 'كاش',
      bank: 'بنك',
      transfer: 'بنك',
      card: 'بنك',
      wallet: 'كاش',
      split: 'كاش',
      pending: 'غير مسدد'
    },
    currency: 'ج.س',
    welcomeUser: 'مرحباً'
  },
  en: {
    brand: 'Nova',
    brandFull: 'Nova POS',
    brandSubtitle: 'Restaurant & Inventory Management',
    loginTitle: 'Sign In',
    loginSubtitle: 'Welcome to Nova Restaurant Management System',
    username: 'Username',
    password: 'Password',
    loginBtn: 'Sign In',
    loggingIn: 'Signing in...',
    loginError: 'Invalid username or password',
    loginRequired: 'Please enter username and password',
    logout: 'Sign Out',
    language: 'Language',
    arabic: 'العربية',
    english: 'English',
    quickPos: 'Quick POS Screen',
    systemFooter: 'Integrated System • SQLite + React',
    loading: 'Loading...',
    nav: {
      dashboard: 'Dashboard',
      pos: 'Point of Sale (POS)',
      orders: 'Invoices & Refunds',
      purchases: 'Purchases & Suppliers',
      inventory: 'Inventory & Waste',
      stocktake: 'Stocktake & Adjustments',
      recipes: 'Recipes & Costing',
      finance: 'Costs, Profit & Reports',
      settings: 'Data & Settings',
      users: 'Users & Permissions'
    },
    permLevels: {
      none: 'No access',
      view: 'View only',
      edit: 'View & edit'
    },
    noAccess: 'You do not have permission to access this screen',

    orderTypes: {
      dine_in: 'Dine-in / Table',
      takeaway: 'Takeaway',
      delivery: 'Delivery'
    },
    orderStatus: {
      open: 'Open',
      completed: 'Completed',
      cancelled: 'Cancelled',
      refunded: 'Fully Refunded',
      partially_refunded: 'Partially Refunded'
    },
    paymentMethods: {
      cash: 'Cash',
      bank: 'Bank',
      transfer: 'Bank',
      card: 'Bank',
      wallet: 'Cash',
      split: 'Cash',
      pending: 'Unpaid'
    },
    currency: 'SDG',
    welcomeUser: 'Welcome'
  }
};

export function getLang() {
  try {
    return localStorage.getItem('nova_lang') === 'en' ? 'en' : 'ar';
  } catch {
    return 'ar';
  }
}

export function setLang(lang) {
  const value = lang === 'en' ? 'en' : 'ar';
  try {
    localStorage.setItem('nova_lang', value);
  } catch {
    // ignore
  }
  applyDocumentLang(value);
  return value;
}

export function applyDocumentLang(lang) {
  const value = lang === 'en' ? 'en' : 'ar';
  if (typeof document !== 'undefined') {
    document.documentElement.lang = value;
    document.documentElement.dir = value === 'ar' ? 'rtl' : 'ltr';
    document.title = value === 'ar'
      ? 'نوفا | نظام الكاشير وإدارة المطعم'
      : 'Nova | Restaurant POS & Management';
  }
}

export function t(lang, key) {
  const dict = translations[lang] || translations.ar;
  const parts = key.split('.');
  let cur = dict;
  for (const p of parts) {
    if (cur && typeof cur === 'object' && p in cur) {
      cur = cur[p];
    } else {
      return key;
    }
  }
  return typeof cur === 'string' ? cur : key;
}

export function getDict(lang) {
  return translations[lang] || translations.ar;
}

export { translations };
