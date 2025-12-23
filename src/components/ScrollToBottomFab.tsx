import { useEffect, useState } from 'react'
import { Fab, Tooltip } from '@mui/material'
import SouthIcon from '@mui/icons-material/South'

type Props = {
  containerRef?: React.RefObject<HTMLElement>
  offsetBottom?: number
}

export default function ScrollToBottomFab({ containerRef, offsetBottom = 180 }: Props) {
  const [show, setShow] = useState(false)

  useEffect(() => {
    const el: HTMLElement | Window = containerRef?.current ?? window

    const onScroll = () => {
      const y =
        el === window ? window.scrollY : (el as HTMLElement).scrollTop
      const max =
        el === window
          ? document.documentElement.scrollHeight - window.innerHeight
          : (el as HTMLElement).scrollHeight - (el as HTMLElement).clientHeight
      setShow(y < max - 200) // show when not near bottom
    }

    // init + bind
    onScroll()
    el.addEventListener('scroll', onScroll as any, { passive: true })

    // cleanup
    return () => el.removeEventListener('scroll', onScroll as any)
  }, [containerRef?.current])  // ⬅️ key change


  const scrollDown = () => {
    const el: any = containerRef?.current ?? window
    if (el === window) {
      window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'smooth' })
    } else {
      el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' })
    }
  }

  return (
    <div
      className="scroll-bottom-fab"
      style={{ opacity: show ? 1 : 0, pointerEvents: show ? 'auto' : 'none', bottom: offsetBottom }}
    >
      <Tooltip title="Jump to bottom">
        <Fab size="medium" onClick={scrollDown}>
          <img
            src="/images/Scroll.svg"
            alt="Scroll down"
            style={{ width: 50, height: 50 }}
          />
        </Fab>
      </Tooltip>
    </div>
  )
}
