import { app } from './appInstance'
import { createAppCheck, getAppCheckToken } from './appCheck'
import { getAuth, connectAuthEmulator } from 'firebase/auth'
import { getFirestore, connectFirestoreEmulator } from 'firebase/firestore'
import { getStorage, connectStorageEmulator } from 'firebase/storage'
const appCheck = createAppCheck(app, import.meta.env)
const auth = getAuth(app)
const db = getFirestore(app)
const storage = getStorage(app)

// Fail fast on network/configuration errors (10s instead of default 2min retry loop)
storage.maxUploadRetryTime = 10000
storage.maxOperationRetryTime = 10000

if (import.meta.env.VITE_USE_EMULATORS === 'true') {
  connectAuthEmulator(auth, 'http://127.0.0.1:9099')
  connectFirestoreEmulator(db, '127.0.0.1', 8080)
  connectStorageEmulator(storage, '127.0.0.1', 9199)
}

export { auth, db, storage, appCheck }

export async function ensureAppCheckToken() {
  return getAppCheckToken(appCheck, import.meta.env)
}
export {
  validateComplaintPhoto,
  uploadComplaintPhoto,
  validateProfilePhoto,
  uploadProfilePhoto,
  uploadComplaintAudio,
  deleteStorageFile,
  deleteComplaintEvidence,
} from './storage'
export default app
