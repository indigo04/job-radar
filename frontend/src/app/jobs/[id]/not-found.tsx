import { Missing } from "../../../components/feedback/missing";

/** Invalid, removed and inactive IDs share the same public message. */
export default function NotFound() {
  return <Missing message="This vacancy is unavailable." />;
}
