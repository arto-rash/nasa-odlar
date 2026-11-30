// The map fills the content area: its placeholder does too, so nothing jumps when it arrives.
export default function MapLoading() {
  return <div className="fixed inset-x-0 bottom-0 top-[61px] bg-bg lg:left-[264px] lg:top-0" aria-busy="true"><div className="skeleton absolute inset-3 rounded-xl" /></div>;
}
