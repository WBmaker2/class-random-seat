export type CloudOperationToken = {
  generation: number;
  uid: string;
};

export function createCloudOperationGuard() {
  let generation = 0;
  let currentUid: string | null = null;
  let disposed = false;

  return {
    begin(uid: string): CloudOperationToken {
      generation += 1;
      return { generation, uid };
    },
    dispose() {
      disposed = true;
      generation += 1;
    },
    invalidate() {
      generation += 1;
    },
    isCurrent(token: CloudOperationToken) {
      return !disposed && token.generation === generation && token.uid === currentUid;
    },
    setCurrentUser(uid: string | null) {
      currentUid = uid;
      generation += 1;
    },
  };
}
