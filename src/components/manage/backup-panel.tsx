import { ChangeEvent } from "react";
import { StatCard } from "@/components/shared-app-ui";
import clsx from "clsx";
import styles from "@/components/dashboard-app.module.css";
import { Translation } from "@/lib/i18n";

type BackupPanelProps = {
  authLoading: boolean;
  classCount: number;
  hasFirebaseConfig: boolean;
  lastBackupAt?: string;
  lastRestoreAt?: string;
  onBackupToCloud: () => void;
  onExport: () => void;
  onImportFile: (event: ChangeEvent<HTMLInputElement>) => void;
  onRecoverPrevious: () => void;
  onRestoreFromCloud: () => void;
  onSignIn: () => void;
  recoveryAvailable: boolean;
  signedIn: boolean;
  t: Translation;
  formatDate: (value?: string) => string;
};

export function BackupPanel({
  authLoading,
  classCount,
  formatDate,
  hasFirebaseConfig,
  lastBackupAt,
  lastRestoreAt,
  onBackupToCloud,
  onExport,
  onImportFile,
  onRecoverPrevious,
  onRestoreFromCloud,
  onSignIn,
  recoveryAvailable,
  signedIn,
  t,
}: BackupPanelProps) {
  return (
    <section className={clsx(styles.card, styles.cardInner)} data-testid="manage-section-backup">
      <div className={styles.cardHeader}>
        <div>
          <h2 className={styles.cardTitle}>{t("backup")}</h2>
          <p className={styles.muted}>{t("backupSectionHint")}</p>
        </div>
      </div>

      <div className={styles.backupGroups}>
        <div className={styles.backupGroup}>
          <div>
            <h3 className={styles.cardTitle}>{t("portableBackup")}</h3>
            <p className={styles.muted}>{t("portableBackupBody")}</p>
          </div>
          <div className={styles.inlineActions}>
            <button className={styles.button} onClick={onExport} type="button">
              {t("exportJson")}
            </button>
            <label className={styles.ghostButton} htmlFor="portable-backup-input">
              {t("importJson")}
            </label>
            <input
              accept="application/json,.json"
              className={styles.srOnly}
              data-testid="portable-backup-input"
              id="portable-backup-input"
              onChange={onImportFile}
              type="file"
            />
            {recoveryAvailable ? (
              <button className={styles.ghostButton} onClick={onRecoverPrevious} type="button">
                {t("restorePreviousLocalData")}
              </button>
            ) : null}
          </div>
        </div>

        <div className={styles.backupGroup}>
          <div>
            <h3 className={styles.cardTitle}>{t("cloudBackupTitle")}</h3>
            <p className={styles.muted}>{t("cloudBackupBody")}</p>
          </div>
          {hasFirebaseConfig ? (
            signedIn ? (
              <div className={styles.inlineActions}>
                <button className={styles.button} onClick={onBackupToCloud} type="button">
                  {t("backupNow")}
                </button>
                <button className={styles.ghostButton} onClick={onRestoreFromCloud} type="button">
                  {t("restoreFromCloud")}
                </button>
              </div>
            ) : (
              <div className={styles.inlineActions}>
                <p className={styles.helper}>{t("backupReady")}</p>
                <button className={styles.button} disabled={authLoading} onClick={onSignIn} type="button">
                  {t("signIn")}
                </button>
              </div>
            )
          ) : (
            <div className={styles.emptyState}>{t("backupUnavailable")}</div>
          )}
        </div>

        <div className={styles.gridStats}>
          <StatCard label={t("lastBackupAt")} value={formatDate(lastBackupAt) || "-"} />
          <StatCard label={t("lastRestoreAt")} value={formatDate(lastRestoreAt) || "-"} />
          <StatCard label={t("classPanel")} value={`${classCount}`} />
        </div>
      </div>
    </section>
  );
}
