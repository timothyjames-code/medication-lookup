import { ListsPanel } from "./ListsPanel";
import { listsUseBrowser } from "./list-client";
import { SearchPage } from "./SearchPage";
import { useMedicationLists } from "./use-medication-lists";

export function Workspace() {
  const lists = useMedicationLists();

  return (
    <div>
      <SearchPage
        selectedListName={lists.selectedListName}
        listReady={lists.listReady}
        savedRxcuis={lists.savedRxcuis}
        addingRxcui={lists.addingRxcui}
        addNotice={lists.addNotice}
        addNoticeIsError={lists.addNoticeIsError}
        onAddToList={(result) => {
          void lists.addMedication(result);
        }}
      />
      <ListsPanel
        lists={lists.lists}
        listStatus={lists.listStatus}
        listError={lists.listError}
        detail={lists.detail}
        detailStatus={lists.detailStatus}
        detailError={lists.detailError}
        selectedId={lists.selectedId}
        actionError={lists.actionError}
        deletingId={lists.deletingId}
        removingRxcui={lists.removingRxcui}
        creating={lists.creating}
        listsInBrowser={listsUseBrowser()}
        onRetry={lists.retry}
        onCreate={lists.createList}
        onSelect={lists.selectList}
        onDelete={(id) => {
          void lists.deleteList(id);
        }}
        onRemove={(rxcui) => {
          void lists.removeMedication(rxcui);
        }}
      />
    </div>
  );
}
