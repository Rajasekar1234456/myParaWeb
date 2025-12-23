import { toast } from 'react-toastify'
import type { ToastOptions } from 'react-toastify'

const BASE: ToastOptions = {
  position: 'top-right',
  autoClose: 3500,
  closeOnClick: true,
  pauseOnHover: true,
  draggable: true,
  theme: 'dark',
  hideProgressBar: false,
}

export const showSuccessToast = (msg: string, opts?: ToastOptions) =>
  toast.success(msg, { ...BASE, icon: '✅', ...opts })

export const showErrorToast = (msg: string, opts?: ToastOptions) =>
  toast.error(msg, { ...BASE, icon: '⚠️', ...opts })
