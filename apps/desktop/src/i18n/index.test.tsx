import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { useTranslation } from 'react-i18next';
import i18n from './index';

function TranslationPreview() {
  const { t } = useTranslation();
  return <p data-testid="translation">{t('settings.importSuccess', { accounts: 2, records: 17 })}</p>;
}

afterEach(async () => {
  cleanup();
  await i18n.changeLanguage('zh-CN');
});

it('updates mounted React translations when switching among supported languages', async () => {
  render(<TranslationPreview />);
  for (const language of ['zh-CN', 'en-US', 'ja-JP']) {
    await act(async () => { await i18n.changeLanguage(language); });
    const text = screen.getByTestId('translation').textContent;
    expect(text).toBe(i18n.t('settings.importSuccess', { accounts: 2, records: 17 }));
    expect(text).toContain('2');
    expect(text).toContain('17');
    expect(text).not.toContain('{{');
    expect(i18n.t('settings.originalAuthor')).not.toBe('settings.originalAuthor');
    expect(i18n.t('settings.maintainer')).not.toBe('settings.maintainer');
  }
});

it('keeps Chinese fallback and explicit defaults for missing translations', async () => {
  await i18n.changeLanguage('fr-FR');
  expect(i18n.t('nav.stats')).toBe('数据统计');
  expect(i18n.t('missing.upgrade.test', { defaultValue: 'fallback text' })).toBe('fallback text');
});

it('renders interpolated account names as text without HTML injection or double escaping', () => {
  function AccountPreview() {
    const { t } = useTranslation();
    return <p data-testid="account-name">{t('settings.clearCurrentDesc', { name: '<img src=x> & Alice', count: 3 })}</p>;
  }
  render(<AccountPreview />);
  const element = screen.getByTestId('account-name');
  expect(element.textContent).toContain('<img src=x> & Alice');
  expect(element.textContent).toContain('3');
  expect(element.querySelector('img')).toBeNull();
});
