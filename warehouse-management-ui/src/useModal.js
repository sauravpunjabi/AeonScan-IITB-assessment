import { useLayoutEffect } from 'react'

/**
 * Opens a <dialog> as a modal while the component is mounted and closes it on unmount,
 * returning focus to whatever opened it. A layout effect is used because its cleanup runs
 * before React removes the dialog from the page; afterwards the browser can't restore focus.
 */
export function useModal(dialogRef) {
  useLayoutEffect(() => {
    const element = dialogRef.current
    const opener = document.activeElement
    element.showModal()
    return () => {
      element.close()
      if (opener?.isConnected) opener.focus()
    }
  }, [dialogRef])
}
