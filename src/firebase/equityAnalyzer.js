import {
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  serverTimestamp,
} from 'firebase/firestore'
import { db } from './services'
import {
  DEFAULT_EQUITY_WEIGHTS,
  DEFAULT_UNDERSERVED_THRESHOLDS,
} from '@/config/equityAnalyzer'

export const EQUITY_CONFIG_COLLECTION = 'equityConfigurations'
const DEFAULT_CONFIG_ID = 'default'

export async function fetchComplaintsForEquityAnalysis(customDb = db) {
  const snap = await getDocs(collection(customDb, 'issues'))
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }))
}

export async function getEquityConfig(customDb = db) {
  const ref = doc(customDb, EQUITY_CONFIG_COLLECTION, DEFAULT_CONFIG_ID)
  const snap = await getDoc(ref)
  if (!snap.exists()) {
    return {
      weights: { ...DEFAULT_EQUITY_WEIGHTS },
      thresholds: { ...DEFAULT_UNDERSERVED_THRESHOLDS },
    }
  }
  const data = snap.data()
  return {
    weights: { ...DEFAULT_EQUITY_WEIGHTS, ...(data.weights || {}) },
    thresholds: { ...DEFAULT_UNDERSERVED_THRESHOLDS, ...(data.thresholds || {}) },
  }
}

export async function saveEquityConfig(config, user, customDb = db) {
  const ref = doc(customDb, EQUITY_CONFIG_COLLECTION, DEFAULT_CONFIG_ID)
  const payload = {
    weights: { ...DEFAULT_EQUITY_WEIGHTS, ...(config.weights || {}) },
    thresholds: { ...DEFAULT_UNDERSERVED_THRESHOLDS, ...(config.thresholds || {}) },
    updatedBy: user?.uid || 'unknown',
    updatedAt: serverTimestamp(),
  }
  await setDoc(ref, payload, { merge: true })
  return payload
}
