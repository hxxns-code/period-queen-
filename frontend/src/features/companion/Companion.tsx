import { ErrorBox, Loading, NotBuilt, PageTitle } from "../../components/ui";
import { useAsync } from "../../hooks/useAsync";
import { api } from "../../services/api";

export default function Companion() {
  const st = useAsync(() => api.companionStatus());
  if (st.loading) return <Loading />;
  if (st.error) return <ErrorBox message={st.error} retry={st.reload} />;
  return (
    <div className="space-y-4">
      <PageTitle>Companion</PageTitle>
      <NotBuilt title="AI companion">{st.data?.message} no messages are sent anywhere, and no AI provider is contacted. see docs/product-roadmap.md for the plan, including the separate health-safety layer and consent step.</NotBuilt>
    </div>
  );
}
