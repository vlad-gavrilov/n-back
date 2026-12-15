import { useEffect, useState } from 'react'
import { dictionaries, initialLocale, saveLocale } from '../i18n'
import { writePreference } from './storage'

type Theme = 'light' | 'dark'

function initialTheme(): Theme {
  // Start with the theme already applied by index.html.
  return document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light'
}

export function usePreferences() {
  const [locale, setLocale] = useState(initialLocale)
  const [theme, setTheme] = useState(initialTheme)
  const t = dictionaries[locale]

  useEffect(() => {
    document.documentElement.lang = locale
    document.title = t.title
    document.querySelector('meta[name="description"]')?.setAttribute('content', t.description)
    saveLocale(locale)
  }, [locale, t])

  useEffect(() => {
    document.documentElement.dataset.theme = theme
    const color = theme === 'light' ? '#F5F6F8' : '#151820'
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', color)
  }, [theme])

  function toggleTheme(): void {
    const next = theme === 'light' ? 'dark' : 'light'
    writePreference('nback-theme', next)
    setTheme(next)
  }
  return { locale, setLocale, t, theme, toggleTheme }
}
