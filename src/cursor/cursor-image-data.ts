/*
  ? Built-in cursor images, inlined as data URLs so the package needs no image handling from the
  ? app's bundler. Windows' is the real aero_arrow (PNG), macOS' and Ubuntu's are vectors.
*/

function svgToDataUrl(svg: string): string {
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

// ? Windows' aero_arrow.cur frame for the 100% display scale, 32x32. Higher scales upscale it.
export const cursorWindows: string =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAACAAAAAgCAMAAABEpIrGAAAAIGNIUk0AAHomAACAhAAA+gAAAIDoAAB1MAAA6mAAADqYAAAXcJy6UTwAAABIUExURQAAAAABDgIFFgECEAAADgECEAIEFQEBDwECEQABDwEBDwEBEAMFGAECEgIFF/////j5+/Dw8+jo6uHh4/T097O0vMLCydbW2EZCW3oAAAAPdFJOUwDnN730vE3TtNfRzBqeMSuykU8AAAABYktHRA8YugDZAAAACXBIWXMAAADIAAAAyABj+uetAAAAB3RJTUUH6gwcDCodoUPO9wAAAAFvck5UAc+id5oAAABySURBVDjL7dHJDoAgDATQsqjgNi4o//+ngtut5WziXOelaVNSmuQoUxAKBaFQEAnIIgNRnEASFxDEDSZW3AAzJx6AhREvwGpYENKSORwIdkNV81cEqxusDQtST26H40aY1JP2iK34UxfRiaD3w0h/vp4D1IsFuZIGp2cAAAAldEVYdGRhdGU6Y3JlYXRlADIwMjYtMTItMjhUMTI6NDI6MjkrMDA6MDBWU7thAAAAJXRFWHRkYXRlOm1vZGlmeQAyMDI2LTEyLTI4VDEyOjQyOjI5KzAwOjAwJw4D3QAAACh0RVh0ZGF0ZTp0aW1lc3RhbXAAMjAyNi0xMi0yOFQxMjo0MjoyOSswMDowMHAbIgIAAAAASUVORK5CYII=";

export const cursorMac: string = svgToDataUrl(`<svg width="24" height="24" viewBox="0 0 256 256" fill="none" xmlns="http://www.w3.org/2000/svg">
<g filter="url(#filter0_d_40_365)">
<path fill-rule="evenodd" clip-rule="evenodd" d="M84.1001 48.5601V173.06L110.8 146.56L136.3 207.56L158.3 197.06L133.8 139.06H172.8L84.1001 48.5601Z" fill="#000000"/>
<path d="M88.0281 44.7102L78.6001 35.0909V48.5601V173.06V186.268L87.9746 176.964L108.876 156.218L131.225 209.681L133.454 215.013L138.669 212.524L160.669 202.024L165.411 199.76L163.366 194.92L142.094 144.56H172.8H185.892L176.728 135.21L88.0281 44.7102Z" stroke="#FFFFFF" stroke-width="11"/>
</g>
<defs>
<filter id="filter0_d_40_365" x="55.1001" y="13.6218" width="155.883" height="230.843" filterUnits="userSpaceOnUse" color-interpolation-filters="sRGB">
<feFlood flood-opacity="0" result="BackgroundImageFix"/>
<feColorMatrix in="SourceAlpha" type="matrix" values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 127 0" result="hardAlpha"/>
<feOffset dx="-3" dy="7"/>
<feGaussianBlur stdDeviation="7.5"/>
<feColorMatrix type="matrix" values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0.3 0"/>
<feBlend mode="normal" in2="BackgroundImageFix" result="effect1_dropShadow_40_365"/>
<feBlend mode="normal" in="SourceGraphic" in2="effect1_dropShadow_40_365" result="shape"/>
</filter>
</defs>
</svg>`);

export const cursorUbuntu: string = svgToDataUrl(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="24" height="24">
  <path
    d="M2,2 L2,18.440233 L5.712311,14.816311 L7.833631,19.14734 C8.353229,20.318717 11.054492,19.376864 10.286408,17.810465 L8.187184,13.313709 L12.871766,13.313665 Z"
    fill="#000000"
    stroke="#FFFFFF"
    stroke-width="1"
    stroke-linecap="butt"
    stroke-linejoin="miter"
    stroke-miterlimit="10"
  />
</svg>`);
