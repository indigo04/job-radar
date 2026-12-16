import { LoadingFrame } from "../../../components/feedback/skeleton";
import { panel } from "../../../components/styles";
import { DetailSkeleton } from "../../../features/vacancies/detail/skeleton";

/** Mirror the standalone vacancy width while the owner and job are resolved. */
export default function Loading() {
  return (
    <LoadingFrame label="Loading vacancy…">
      <div
        className={
          panel + " @container mx-auto my-5 max-w-[61rem] p-4 tablet:p-8"
        }
      >
        <DetailSkeleton />
      </div>
    </LoadingFrame>
  );
}
