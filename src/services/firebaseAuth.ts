import { initializeApp, getApps, getApp } from 'firebase/app';
import {
  getAuth,
  signInWithPopup,
  GoogleAuthProvider,
  onAuthStateChanged,
  User,
  signOut,
} from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';

export const firebaseApp = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
export const auth = getAuth(firebaseApp);

export const DRIVE_READONLY_SCOPE = 'https://www.googleapis.com/auth/drive.readonly';

const provider = new GoogleAuthProvider();
provider.addScope(DRIVE_READONLY_SCOPE);
provider.setCustomParameters({
  prompt: 'select_account',
});

const TOKEN_STORAGE_KEY = 'multiplex_drive_token';
const TOKEN_EXPIRY_KEY = 'multiplex_drive_token_expiry';

let cachedAccessToken: string | null = null;

function restoreTokenFromSession(): string | null {
  if (cachedAccessToken) return cachedAccessToken;
  try {
    const token = sessionStorage.getItem(TOKEN_STORAGE_KEY);
    const expiry = Number(sessionStorage.getItem(TOKEN_EXPIRY_KEY) || '0');
    if (token && expiry > Date.now() + 30_000) {
      cachedAccessToken = token;
      return token;
    }
    sessionStorage.removeItem(TOKEN_STORAGE_KEY);
    sessionStorage.removeItem(TOKEN_EXPIRY_KEY);
  } catch {
    // Ignore storage unavailability
  }
  return null;
}

function saveTokenToSession(token: string | null) {
  cachedAccessToken = token;
  try {
    if (token) {
      sessionStorage.setItem(TOKEN_STORAGE_KEY, token);
      // Google OAuth access tokens typically last 3600s; store 55m window
      sessionStorage.setItem(TOKEN_EXPIRY_KEY, String(Date.now() + 55 * 60 * 1000));
    } else {
      sessionStorage.removeItem(TOKEN_STORAGE_KEY);
      sessionStorage.removeItem(TOKEN_EXPIRY_KEY);
    }
  } catch {
    // Ignore storage unavailability
  }
}

/**
 * Initialize auth listener. Keeps Firebase user signed in across page reloads
 * even if the Google Drive OAuth access token needs a refresh.
 */
export const initAuth = (
  onAuthSuccess?: (user: User, token: string | null) => void,
  onAuthFailure?: () => void
) => {
  return onAuthStateChanged(auth, async (user: User | null) => {
    if (user) {
      const token = restoreTokenFromSession();
      if (onAuthSuccess) onAuthSuccess(user, token);
    } else {
      saveTokenToSession(null);
      if (onAuthFailure) onAuthFailure();
    }
  });
};

/**
 * Trigger Google sign in popup to authenticate user & request Google Drive access token.
 */
export const googleSignIn = async (): Promise<{ user: User; accessToken: string } | null> => {
  try {
    const result = await signInWithPopup(auth, provider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error('Failed to retrieve access token from Google sign in');
    }

    saveTokenToSession(credential.accessToken);
    return { user: result.user, accessToken: credential.accessToken };
  } catch (error: unknown) {
    console.error('Google Sign In error:', error);
    throw error;
  }
};

export const getAccessToken = async (): Promise<string | null> => {
  return restoreTokenFromSession();
};

export const setCachedAccessToken = (token: string | null) => {
  saveTokenToSession(token);
};

export const logout = async (): Promise<void> => {
  await signOut(auth);
  saveTokenToSession(null);
};
