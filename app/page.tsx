import { redirect } from "next/navigation";

/** Land on the Customer Support Portal by default. */
export default function Home() {
  redirect("/chat");
}
