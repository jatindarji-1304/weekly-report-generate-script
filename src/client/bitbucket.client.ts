import {
  type BitbucketPullRequest,
  type BitbucketSearchResponse,
} from "../types/BitbucketResponse";

export type BitbucketPullRequestWithRepo = BitbucketPullRequest & {
  repo_slug: string;
};

async function get_prs_for_repo(
  workspace: string,
  repo_slug: string,
  account_id: string,
  since: Date,
  credentials: string,
): Promise<BitbucketPullRequestWithRepo[]> {
  const q = `state="MERGED" AND author.account_id="${account_id}" AND updated_on>=${since.toISOString()}`;

  let url: string | undefined =
    `https://api.bitbucket.org/2.0/repositories/${workspace}/${repo_slug}/pullrequests` +
    `?q=${encodeURIComponent(q)}&sort=-updated_on&pagelen=50`;

  const prs: BitbucketPullRequestWithRepo[] = [];

  while (url) {
    const response: Response = await fetch(url, {
      headers: {
        // eslint-disable-next-line @typescript-eslint/naming-convention
        Authorization: `Basic ${credentials}`,
        // eslint-disable-next-line @typescript-eslint/naming-convention
        Accept: "application/json",
      },
    });

    if (!response.ok) {
      throw new Error(
        `Bitbucket API failed for ${repo_slug}: ${response.status} ${await response.text()}`,
      );
    }

    const data = (await response.json()) as BitbucketSearchResponse;
    prs.push(...data.values.map((pr) => ({ ...pr, repo_slug })));
    url = data.next;
  }

  return prs;
}

export async function get_bitbucket_prs_last_week(): Promise<BitbucketPullRequestWithRepo[]> {
  const workspace = process.env.BITBUCKET_WORKSPACE;
  const repo_slugs = (process.env.BITBUCKET_REPO_SLUGS ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  const email = process.env.BITBUCKET_EMAIL;
  const api_token = process.env.BITBUCKET_API_TOKEN;
  const account_id = process.env.BITBUCKET_ACCOUNT_ID;

  if (!workspace || repo_slugs.length === 0 || !email || !api_token || !account_id) {
    throw new Error(
      "Missing BITBUCKET_WORKSPACE, BITBUCKET_REPO_SLUGS, BITBUCKET_EMAIL, BITBUCKET_API_TOKEN, or BITBUCKET_ACCOUNT_ID",
    );
  }

  const credentials = Buffer.from(`${email}:${api_token}`).toString("base64");
  const seven_days_ago = new Date();
  seven_days_ago.setDate(seven_days_ago.getDate() - 7);

  const results = await Promise.all(
    repo_slugs.map((slug) =>
      get_prs_for_repo(workspace, slug, account_id, seven_days_ago, credentials),
    ),
  );

  return results
    .flat()
    .sort((a, b) => new Date(b.updated_on).getTime() - new Date(a.updated_on).getTime());
}