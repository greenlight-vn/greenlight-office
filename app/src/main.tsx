import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import { applyTheme } from './theme'
applyTheme()
import App from './App.tsx'
import './themes.css'
import './modern.css'
import './mobile.css'
import { ping } from './device'
// Thống kê ẩn danh: một lượt khởi động (mã máy ngẫu nhiên, phiên bản, nền tảng)
ping('start')

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
