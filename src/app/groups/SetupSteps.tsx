export function SetupSteps({ step }: { step: number }) {
  return (
    <ol className="setup-steps" aria-label="Group setup">
      {["Group", "Questions", "Invite"].map((label, i) => (
        <li key={label} aria-current={step === i + 1 ? "step" : undefined} className={step > i + 1 ? "complete" : ""}>
          <span aria-hidden="true">{step > i + 1 ? "✓" : i + 1}</span>{label}
        </li>
      ))}
    </ol>
  );
}
