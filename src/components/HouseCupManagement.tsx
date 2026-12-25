// Lucas — 24/12/2026: Exibe o ranking e o histórico da Copa das Casas.
import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/lib/auth";
import { QueryState } from "@/lib/feedback";
import { academic } from "@/repositories/academic";
import { HouseCrest } from "./HouseCrest";
import { HousePointsManagement } from "./HousePointsManagement";

export function HouseCupManagement() {
  const auth = useAuth();
  const ranking = useQuery({
    queryKey: ["academic", "house-ranking"],
    queryFn: academic.houseRanking,
    staleTime: 30000,
  });

  const history = useQuery({
    queryKey: ["academic", "house-points-recent", auth.profile?.id],
    queryFn: async () => {
      const [entries, characters, houses] = await Promise.all([
        academic.recentHousePoints(),
        academic.directory(),
        academic.pointHouses(),
      ]);
      const characterMap = new Map(characters.map((character) => [character.id, character]));
      const houseMap = new Map(houses.map((house) => [house.id, house]));
      return entries.map((entry) => {
        const character = characterMap.get(entry.character_id);
        const house = character?.house_id ? houseMap.get(character.house_id) : undefined;
        return { ...entry, character, house };
      });
    },
    enabled: auth.isStaff || auth.isProfessor,
    staleTime: 30000,
  });

  return (
    <>
    <section className="aurora-surface space-y-4 rounded-2xl border border-border bg-card/70 p-5 md:p-7">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-2xl text-gold">Copa das Casas</h2>
        {(auth.isStaff || auth.isProfessor) && <HousePointsManagement />}
      </div>
      <QueryState loading={ranking.isPending} error={ranking.error}>
        {[...(ranking.data ?? [])].sort((a, b) => b.total - a.total).map((house, index) => (
          <div key={house.slug} className="flex items-center gap-3 border-b border-border py-3">
            <span>{index + 1}.</span>
            <HouseCrest slug={house.slug} alt="" className="h-10 w-10 object-contain" />
            <span className="flex-1">{house.name}</span>
            <strong>{house.total} pontos</strong>
          </div>
        ))}
      </QueryState>
    </section>
    {(auth.isStaff || auth.isProfessor) && (
      <section className="aurora-surface space-y-4 rounded-2xl border border-border bg-card/70 p-5 md:p-7">
        <div>
          <h2 className="text-xl text-gold">Histórico de pontuação</h2>
          <p className="mt-1 text-sm text-muted-foreground">Últimos lançamentos das casas.</p>
        </div>
        <QueryState loading={history.isPending} error={history.error}>
          {!history.data?.length && (
            <p className="text-sm text-muted-foreground">Nenhum lançamento disponível.</p>
          )}
          {history.data?.map((entry) => (
            <article
              key={entry.id}
              className="rounded-xl border border-border bg-background/40 p-4"
            >
              <div className="flex flex-wrap items-center gap-3">
                {entry.house && (
                  <HouseCrest slug={entry.house.slug} alt="" className="h-10 w-10 object-contain" />
                )}
                <div className="min-w-0 flex-1">
                  <h3 className="font-medium">{entry.character?.name ?? "Personagem indisponível"}</h3>
                  <p className="text-sm text-muted-foreground">{entry.house?.name ?? "Casa indisponível"}</p>
                </div>
                <strong className={entry.points < 0 ? "text-red-400" : "text-gold"}>
                  {entry.points > 0 ? "+" : ""}{entry.points} pontos
                </strong>
              </div>
              <p className="mt-3 break-words text-sm">{entry.reason}</p>
              <time className="mt-2 block text-xs text-muted-foreground" dateTime={entry.created_at}>
                {new Date(entry.created_at).toLocaleString("pt-BR")}
              </time>
            </article>
          ))}
        </QueryState>
      </section>
    )}
    </>
  );
}
