import { LoadingFrame } from "../../components/feedback/skeleton";
import { ResultsSkeleton } from "../../features/vacancies/list/skeleton";

/** Reserve the header as well as the results during the initial session check. */
export default function Loading() {
  return (
    <LoadingFrame label="Loading vacancies…">
      <ResultsSkeleton />
    </LoadingFrame>
  );
}
