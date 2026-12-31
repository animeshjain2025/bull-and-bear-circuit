export default function Placeholder({ title, phase }: { title: string; phase: string }) {
  return (
    <div>
      <h1 className="text-2xl font-bold">{title}</h1>
      <div className="card mt-4 text-slate-500">
        Coming in {phase}. See DESIGN.md and prototype/index.html for the intended screen.
      </div>
    </div>
  )
}
