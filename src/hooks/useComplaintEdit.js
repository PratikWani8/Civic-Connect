import { useState } from 'react'
import { useComplaintEditSave } from './useComplaintEditSave'

export function useComplaintEdit(ownerUid) {
  const [editTarget, setEditTarget] = useState(null)
  const [editTitle, setEditTitle] = useState('')
  const [editDescription, setEditDescription] = useState('')
  const [editAddress, setEditAddress] = useState('')
  const { savingEdit, saveEdit } = useComplaintEditSave()

  const openEdit = (complaint) => {
    setEditTarget(complaint)
    setEditTitle(complaint?.title ?? '')
    setEditDescription(complaint?.description ?? '')
    setEditAddress(complaint?.address ?? '')
  }

  const closeEdit = () => setEditTarget(null)

  const handleEditSave = () =>
    saveEdit(
      editTarget,
      {
        title: editTitle,
        description: editDescription,
        address: editAddress,
      },
      ownerUid,
      () => setEditTarget(null)
    )

  return {
    editTarget,
    setEditTarget,
    editTitle,
    setEditTitle,
    editDescription,
    setEditDescription,
    editAddress,
    setEditAddress,
    savingEdit,
    openEdit,
    closeEdit,
    handleEditSave,
  }
}
