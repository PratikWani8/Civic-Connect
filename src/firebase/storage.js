import { ref, uploadBytes, getDownloadURL } from 'firebase/storage'
import { storage } from './services'

export const MAX_PHOTO_SIZE_BYTES = 5 * 1024 * 1024 // 5MB
export const ALLOWED_PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/jpg']

/**
 * Validates a photo file for complaint attachment.
 * - Must be within 5MB limit
 * - Must be image/jpeg or image/png format
 *
 * @param {File} file
 * @returns {{ valid: boolean, error?: string }}
 */
/**
 * Verify the actual file signature instead of trusting its extension or MIME type.
 */
export async function validateComplaintPhotoIntegrity(file) {
  const validation = validateComplaintPhoto(file)
  if (!validation.valid) return validation

  const bytes = new Uint8Array(await file.slice(0, 8).arrayBuffer())

  const isJpeg =
    bytes.length >= 3 &&
    bytes[0] === 0xff &&
    bytes[1] === 0xd8 &&
    bytes[2] === 0xff

  const isPng =
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a

  if (!isJpeg && !isPng) {
    return {
      valid: false,
      error: 'The file is not a valid JPEG or PNG image.',
    }
  }

  return { valid: true }
}

/**
 * Generate a SHA-256 fingerprint for duplicate evidence detection.
 */
export async function generatePhotoHash(file) {
  if (!globalThis.crypto?.subtle) {
    throw new Error('Secure image hashing is not supported in this browser.')
  }

  const buffer = await file.arrayBuffer()
  const digest = await globalThis.crypto.subtle.digest('SHA-256', buffer)

  return Array.from(new Uint8Array(digest))
    .map(byte => byte.toString(16).padStart(2, '0'))
    .join('')
}

export function validateComplaintPhoto(file) {
  if (!file) {
    return { valid: false, error: 'Please select a photo file.' }
  }

  if (file.size === 0) {
    return {
      valid: false,
      error: 'The selected file is empty. Please select a valid photo.',
    }
  }

  const normalizedType = (file.type || '').toLowerCase()
  const ext = (file.name || '').split('.').pop()?.toLowerCase()
  const isAllowedType =
    ALLOWED_PHOTO_TYPES.includes(normalizedType) ||
    (!normalizedType && ['jpg', 'jpeg', 'png'].includes(ext))

  if (!isAllowedType) {
    return {
      valid: false,
      error: 'Invalid file format. Only JPG and PNG images are supported.',
    }
  }

  if (file.size > MAX_PHOTO_SIZE_BYTES) {
    return {
      valid: false,
      error: 'File size exceeds 5MB limit. Please select a smaller photo.',
    }
  }

  return { valid: true }
}

/**
 * Sanitizes a filename to prevent path traversal or invalid characters.
 *
 * @param {string} name
 * @returns {string}
 */
export function sanitizeFilename(name = 'photo.jpg') {
  const base = name.replace(/^.*[\\/]/, '')
  const safe = base.replace(/[^a-zA-Z0-9._-]/g, '_')
  return safe || 'photo.jpg'
}

function readFileAsDataURL(file) {
  return new Promise((resolve) => {
    if (typeof FileReader === 'undefined') {
      resolve('https://images.unsplash.com/photo-1515162816999-a0c47dc192f7?w=800')
      return
    }

    const reader = new FileReader()
    reader.onerror = () => {
      resolve('https://images.unsplash.com/photo-1515162816999-a0c47dc192f7?w=800')
    }
    reader.onload = () => {
      const result = reader.result
      // Non-string or already compact data URL
      if (typeof result !== 'string' || result.length < 256 * 1024) {
        resolve(result)
        return
      }

      // In browser runtime, downscale large dev mock images to keep Firestore doc comfortably under 1MB limit
      if (typeof window !== 'undefined' && typeof Image !== 'undefined' && typeof document !== 'undefined') {
        try {
          const img = new Image()
          img.onload = () => {
            const maxDim = 800
            let { width, height } = img
            if (width > maxDim || height > maxDim) {
              if (width > height) {
                height = Math.round((height * maxDim) / width)
                width = maxDim
              } else {
                width = Math.round((width * maxDim) / height)
                height = maxDim
              }
            }
            const canvas = document.createElement('canvas')
            canvas.width = width
            canvas.height = height
            const ctx = canvas.getContext('2d')
            if (ctx) {
              ctx.drawImage(img, 0, 0, width, height)
              resolve(canvas.toDataURL('image/jpeg', 0.8))
              return
            }
            resolve(result)
          }
          img.onerror = () => resolve(result)
          img.src = result
          return
        } catch {
          resolve(result)
          return
        }
      }

      resolve(result)
    }
    reader.readAsDataURL(file)
  })
}

/**
 * Uploads a complaint photo to Firebase Cloud Storage.
 * Path: complaint-photos/{complaintId}/{filename}
 *
 * In local dev without storage backend, setting VITE_MOCK_STORAGE=true
 * allows testing the full attachment UI, previews, and zoom without blocking.
 *
 * @param {File} file
 * @param {string} complaintId
 * @param {object} [customStorage] - Optional storage instance for testing
 * @returns {Promise<{ downloadUrl: string, path: string, filename: string }>}
 */
export async function uploadComplaintPhoto(file, complaintId, customStorage = storage) {
  if (!complaintId) {
    throw new Error('A valid complaint ID is required for photo upload.')
  }

  const validation = await validateComplaintPhotoIntegrity(file)
  if (!validation.valid) {
    throw new Error(validation.error)
  }

  const contentHash = await generatePhotoHash(file)
  const uploadedAt = new Date().toISOString()
  const cleanFilename = sanitizeFilename(file.name)
  const storagePath = `complaint-photos/${complaintId}/${cleanFilename}`

  // Dev fixture mode: stub upload with data URL so frontend UI/state testing is unblocked.
  // In automated test runs (MODE === 'test'), do not bypass when custom test storage is passed.
  const isDevFixture =
    import.meta.env.VITE_MOCK_STORAGE === 'true' &&
    (import.meta.env.MODE !== 'test' || customStorage === storage || !customStorage)

  if (isDevFixture) {
    const downloadUrl = await readFileAsDataURL(file)
    return {
      downloadUrl,
      path: storagePath,
      filename: cleanFilename,
      contentHash,
      complaintId,
      uploadedAt,
    }
  }

  try {
    const storageRef = ref(customStorage, storagePath)
    await uploadBytes(storageRef, file, {
      contentType: file.type || 'image/jpeg',
      customMetadata: {
        complaintId,
        contentHash,
        uploadedAt,
      },
    })

    const downloadUrl = await getDownloadURL(storageRef)

    return {
      downloadUrl,
      path: storagePath,
      filename: cleanFilename,
      contentHash,
      complaintId,
      uploadedAt,
    }
  } catch (err) {
    if (
      import.meta.env.DEV &&
      import.meta.env.MODE !== 'test' &&
      import.meta.env.VITE_USE_EMULATORS !== 'true'
    ) {
      console.warn(
        'Firebase Storage upload failed; falling back to dev fixture data URL so filing is unblocked:',
        err
      )
      const downloadUrl = await readFileAsDataURL(file)
      return {
        downloadUrl,
        path: storagePath,
        filename: cleanFilename,
        contentHash,
        complaintId,
        uploadedAt,
      }
    }
    throw err
  }
}

