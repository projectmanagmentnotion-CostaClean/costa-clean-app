export interface ExpenseMutationLock {
  acquire: () => boolean
  release: () => void
}

export function createExpenseMutationLock(): ExpenseMutationLock {
  let locked = false

  return {
    acquire() {
      if (locked) return false
      locked = true
      return true
    },
    release() {
      locked = false
    },
  }
}
