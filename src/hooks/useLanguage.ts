import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { rememberLanguage } from '../config/i18n';

export const useLanguage = () => {
  const { i18n } = useTranslation();

  useEffect(() => {
    // Update HTML attributes based on current language
    updateHtmlAttributes(i18n.language);

    // Listen for language changes
    const handleLanguageChange = (lng: string) => {
      updateHtmlAttributes(lng);
    };

    i18n.on('languageChanged', handleLanguageChange);

    return () => {
      i18n.off('languageChanged', handleLanguageChange);
    };
  }, [i18n]);

  const updateHtmlAttributes = (language: string) => {
    const htmlElement = document.documentElement;
    const bodyElement = document.body;
    
    if (language === 'ar') {
      htmlElement.setAttribute('dir', 'rtl');
      htmlElement.setAttribute('lang', 'ar');
      bodyElement.classList.add('rtl');
    } else {
      htmlElement.setAttribute('dir', 'ltr');
      htmlElement.setAttribute('lang', 'en');
      bodyElement.classList.remove('rtl');
    }
  };

  const changeLanguage = (languageCode: string) => {
    i18n.changeLanguage(languageCode);
    rememberLanguage(languageCode);
  };

  return {
    currentLanguage: i18n.language,
    changeLanguage,
    isRTL: i18n.language === 'ar',
  };
}; 