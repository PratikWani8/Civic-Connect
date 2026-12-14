import { addDoc, collection, getDocs, query, serverTimestamp, where } from 'firebase/firestore'
import { auth, db } from './services'

function toIso(value) {
  if (!value) return null
  if (typeof value.toDate === 'function') return value.toDate().toISOString()
  if (value instanceof Date) return value.toISOString()
  return typeof value === 'string' ? value : null
}

export async function getCitizenComplaintExport(actorUid) {
  const session = auth.currentUser
  if (!session || !actorUid || session.uid !== actorUid || auth.currentUser !== session) {
    throw new Error('You must be signed in to export your complaints.')
  }

  const snapshot = await getDocs(query(
    collection(db, 'issues'),
    where('reportedBy', '==', session.uid)
  ))

  if (auth.currentUser !== session) throw new Error('Your session changed. Please sign in again.')

  return snapshot.docs.map((item) => {
    const data = item.data()
    return {
      id: item.id,
      complaintId: data.complaintId || item.id,
      title: typeof data.title === 'string' ? data.title : '',
      description: typeof data.description === 'string' ? data.description : '',
      category: typeof data.category === 'string' ? data.category : '',
      status: typeof data.status === 'string' ? data.status : '',
      createdAt: toIso(data.createdAt),
      updatedAt: toIso(data.updatedAt),
      resolvedAt: toIso(data.resolvedAt),
    }
  })
}

export async function recordCitizenDataExport(actorUid, recordCount) {
  const session = auth.currentUser
  if (!session || !actorUid || session.uid !== actorUid || auth.currentUser !== session) {
    throw new Error('Your session is no longer valid.')
  }
  if (!Number.isInteger(recordCount) || recordCount < 0 || recordCount > 10000) {
    throw new Error('Invalid export record count.')
  }

  await addDoc(collection(db, 'users', session.uid, 'dataExportEvents'), {
    format: 'json',
    recordCount,
    createdAt: serverTimestamp(),
  })
}
