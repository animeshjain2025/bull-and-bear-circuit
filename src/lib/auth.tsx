import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import {
  GoogleAuthProvider,
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut as fbSignOut,
  type User,
} from 'firebase/auth'
import { auth } from './firebase'

interface AuthState {
  user: User | null
  loading: boolean
  /** Each returns an error message, or null on success. */
  signIn: (email: string, password: string) => Promise<string | null>
  signUp: (email: string, password: string) => Promise<string | null>
  signInWithGoogle: () => Promise<string | null>
  signOut: () => Promise<void>
}

const AuthContext = createContext<AuthState | null>(null)

function friendly(e: unknown): string {
  const code = (e as { code?: string }).code ?? ''
  switch (code) {
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Wrong email or password.'
    case 'auth/email-already-in-use':
      return 'An account with this email already exists — sign in instead.'
    case 'auth/weak-password':
      return 'Password must be at least 6 characters.'
    case 'auth/invalid-email':
      return 'That email address looks invalid.'
    case 'auth/too-many-requests':
      return 'Too many attempts — wait a few minutes and try again.'
    case 'auth/popup-closed-by-user':
      return 'Sign-in window was closed.'
    case 'auth/unauthorized-domain':
      return 'This site is not an authorised domain in Firebase Authentication settings (see README).'
    case 'auth/operation-not-allowed':
      return 'This sign-in method is not enabled in Firebase Authentication (see README).'
    default:
      return (e as { message?: string }).message ?? 'Something went wrong.'
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null)
  const [loading, setLoading] = useState(true)
  const qc = useQueryClient()

  useEffect(() => {
    if (!auth) {
      setLoading(false)
      return
    }
    return onAuthStateChanged(auth, (u) => {
      setUser(u)
      setLoading(false)
    })
  }, [])

  const run = async (fn: () => Promise<unknown>): Promise<string | null> => {
    try {
      await fn()
      return null
    } catch (e) {
      return friendly(e)
    }
  }

  const value: AuthState = {
    user,
    loading,
    signIn: (email, password) =>
      run(() => (auth ? signInWithEmailAndPassword(auth, email, password) : Promise.reject(new Error('Firebase is not configured.')))),
    signUp: (email, password) =>
      run(() => (auth ? createUserWithEmailAndPassword(auth, email, password) : Promise.reject(new Error('Firebase is not configured.')))),
    signInWithGoogle: () =>
      run(() => (auth ? signInWithPopup(auth, new GoogleAuthProvider()) : Promise.reject(new Error('Firebase is not configured.')))),
    async signOut() {
      if (auth) await fbSignOut(auth)
      qc.clear() // drop cached data so the next user never sees the previous one's
    },
  }

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>')
  return ctx
}
