import { t } from '../../i18n/I18nContext';

let _askImpl = null;
let _cancelImpl = null;

// The usual questions; "trash" is for records that go to the recycle bin (30 days).
const preset = (kind, danger = false) => ({
  title: t(`app.confirm.${kind}.title`),
  message: t(`app.confirm.${kind}.message`),
  confirmText: t('app.confirm.yes'),
  cancelText: t('app.confirm.cancel'),
  ...(danger && { danger: true }),
});
const PRESETS = {
  get navigate() { return preset('navigate'); },
  get discard() { return preset('discard'); },
  get create() { return preset('create'); },
  get change() { return preset('change'); },
  get delete() { return preset('delete', true); },
  get trash() { return preset('trash', true); },
};

export function setGlobalAsk(fn /* (options) => Promise<boolean> */) {
  _askImpl = typeof fn === 'function' ? fn : null;

}

// Closes the open confirm dialog (if any) as if "cancel" was pressed: its
// promise resolves false.
export function setGlobalCancel(fn) {
  _cancelImpl = typeof fn === 'function' ? fn : null;
}

export function cancelOpenConfirm() {
  if (typeof _cancelImpl === 'function') _cancelImpl();
}

/**
 * Asks the user to confirm. kind: a preset name or { title, message, confirmText, cancelText, danger }.
 * @returns {Promise<boolean>}
 */
export async function ask(kind, overrides = {}) {
  if (typeof _askImpl !== 'function') {
    console.warn('[confirmBus] not initialized – auto-approve.');
    return Promise.reject(new Error('Confirm not ready yet'));
  }
  const base = typeof kind === 'string' ? (PRESETS[kind] || PRESETS.change) : (kind || {});
  return _askImpl({ ...base, ...overrides });
}
