// Lucas — 24/12/2026: Formulário de gerenciamento dos pontos das casas.
import { useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Trophy, Search } from "lucide-react";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogTrigger,
} from "./ui/dialog";
import { HouseCrest } from "./HouseCrest";
import { useAuth } from "@/lib/auth";
import { academic } from "@/repositories/academic";
import { report } from "@/lib/feedback";
import { toast } from "sonner";

const field =
  "aurora-field w-full rounded-xl border border-border bg-background/60 px-4 py-3 text-sm";
const normalize = (value: string) =>
  value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

export function HousePointsManagement() {
  const auth = useAuth();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState("");
  const [mode, setMode] = useState<"add" | "remove" | "edit">("add");
  const [entry, setEntry] = useState("");
  const [amount, setAmount] = useState("");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const allowed = auth.isProfessor || auth.isStaff;

  const directory = useQuery({
    queryKey: ["house-points-directory", auth.profile?.id],
    queryFn: academic.directory,
    enabled: open && allowed,
  });
  const houses = useQuery({
    queryKey: ["house-points-houses"],
    queryFn: academic.pointHouses,
    enabled: open && allowed,
  });
  const history = useQuery({
    queryKey: ["house-points-history", selected],
    queryFn: () => academic.pointHistory(selected),
    enabled: open && allowed && !!selected,
  });

  const matches = search.trim()
    ? (directory.data ?? [])
        .filter((c) => c.house_id && normalize(c.name).includes(normalize(search.trim())))
        .slice(0, 10)
    : [];
  const character = directory.data?.find((c) => c.id === selected);
  const house = houses.data?.find((h) => h.id === character?.house_id);
  const original = history.data?.find((p) => p.id === entry);

  function resetForm() {
    setSearch("");
    setSelected("");
    setMode("add");
    setEntry("");
    setAmount("");
    setReason("");
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const value = Number(amount);
    if (!allowed || busy || !character || !house || !amount) return;
    if (!Number.isSafeInteger(value) || value < 0 || value > 10) return;
    if (mode !== "edit" && value === 0) return;
    if (mode === "edit" && !original) return;
    const delta = mode === "add" ? value
      : mode === "remove" ? -value
      : value - (original?.points ?? 0);
    if (delta === 0) {
      toast.info("Nenhum ajuste necessário.");
      return;
    }
    setBusy(true);
    try {
      const note = reason.trim()
        ? mode === "edit"
          ? `Correção do lançamento ${original!.id}: ${reason.trim()}`
          : reason.trim()
        : null;
      await academic.award(character.id, delta, note);
      await Promise.all([
        qc.invalidateQueries({ queryKey: ["academic"] }),
        qc.invalidateQueries({ queryKey: ["academic-records"] }),
        qc.invalidateQueries({ queryKey: ["house-points-history", selected] }),
      ]);
      toast.success("Pontos atualizados.");
      resetForm();
      setOpen(false);
    } catch (error) {
      report(error);
    } finally {
      setBusy(false);
    }
  }

  if (!allowed) return null;

  return (
    <Dialog open={open} onOpenChange={(next) => {
      if (busy) return;
      setOpen(next);
      if (!next) resetForm();
    }}>
      <DialogTrigger asChild>
        <button
          type="button"
          className="aurora-action"
          style={{ display: "flex", width: "auto", alignItems: "center", justifyContent: "center", gap: "0.5rem" }}
        >
          <Trophy className="h-4 w-4" />
          Gerenciar pontos
        </button>
      </DialogTrigger>
      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Gerenciar pontos das casas</DialogTitle>
          <DialogDescription>Selecione um personagem para registrar um ajuste.</DialogDescription>
        </DialogHeader>
        <form onSubmit={save} className="space-y-4">
          <label className="block space-y-2 text-sm">
            Buscar personagem
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
              <input
                className={`${field} pl-10`}
                placeholder="Digite o nome do personagem"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setSelected("");
                  setEntry("");
                }}
              />
            </div>
          </label>
          {directory.isPending && <p>Carregando personagens…</p>}
          {directory.error && <p>Não foi possível carregar os personagens.</p>}
          {houses.error && <p>Não foi possível carregar as casas.</p>}
          {!selected && search.trim() && !directory.isPending && !directory.error && (
            <div className="space-y-1">
              {matches.length === 0 && <p>Nenhum personagem encontrado.</p>}
              {matches.map((c) => (
                <button
                  type="button"
                  key={c.id}
                  className="block w-full rounded-lg border border-border p-3 text-left hover:bg-accent"
                  onClick={() => {
                    setSelected(c.id);
                    setSearch(c.name);
                    setEntry("");
                  }}
                >
                  {c.name} · {c.school_year}º ano
                </button>
              ))}
            </div>
          )}
          {character && house && (
            <div className="flex items-center gap-3 rounded-xl border border-gold/30 bg-card p-4">
              <HouseCrest slug={house.slug} alt="" className="h-12 w-12 object-contain" />
              <div>
                <strong>{character.name}</strong>
                <p className="text-sm text-muted-foreground">
                  {house.name} · {character.school_year}º ano
                </p>
              </div>
            </div>
          )}
          {character && (
            <>
              <div className="grid grid-cols-3 gap-2">
                {([
                  ["add", "Adicionar"],
                  ["remove", "Remover"],
                  ["edit", "Editar"],
                ] as const).map(([value, label]) => (
                  <button
                    key={value}
                    type="button"
                    aria-pressed={mode === value}
                    className={`rounded-lg border p-2 text-sm ${
                      mode === value
                        ? "border-gold bg-gold/10 text-gold"
                        : "border-border hover:bg-accent"
                    }`}
                    onClick={() => {
                      setMode(value);
                      setEntry("");
                      setAmount("");
                    }}
                  >
                    {label}
                  </button>
                ))}
              </div>
              {mode === "edit" && (
                <label className="block space-y-2 text-sm">
                  Lançamento a corrigir
                  <select
                    className={field}
                    value={entry}
                    required
                    onChange={(e) => setEntry(e.target.value)}
                  >
                    <option value="">Selecionar lançamento</option>
                    {(history.data ?? []).map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.points} pontos · {p.reason}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <label className="block space-y-2 text-sm">
                {mode === "edit" ? "Valor correto do lançamento" : "Quantidade de pontos"}
                <input
                  className={field}
                  type="number"
                  min={mode === "edit" ? 0 : 1}
                  max={10}
                  step={1}
                  required
                  value={amount}
                  onChange={(e) => {
                    const next = e.target.value;
                    if (next === "" || (Number.isInteger(Number(next)) && Number(next) >= 0 && Number(next) <= 10)) {
                      setAmount(next);
                    }
                  }}
                />
              </label>
              <label className="block space-y-2 text-sm">
                Motivo (opcional)
                <textarea
                  className={field}
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                />
              </label>
              <button
                className="aurora-action w-full"
                disabled={busy || !house || (mode === "edit" && !original)}
              >
                {busy ? "Salvando…" : "Confirmar ajuste"}
              </button>
              <div className="space-y-2 border-t border-border pt-4">
                <h4 className="text-gold">Histórico de pontos</h4>
                {history.isPending && <p>Carregando histórico…</p>}
                {history.error && <p>Não foi possível carregar o histórico.</p>}
                {(history.data ?? []).map((p) => (
                  <p key={p.id} className="border-b border-border py-2 text-sm">
                    {p.points > 0 ? "+" : ""}{p.points} · {p.reason}
                  </p>
                ))}
              </div>
            </>
          )}
        </form>
      </DialogContent>
    </Dialog>
  );
}
