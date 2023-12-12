'use client'
 
export default function myImageLoader({ src, width, quality }) {
  return `https://prnt.sc/${src}?w=${width}&q=${quality || 75}`
}