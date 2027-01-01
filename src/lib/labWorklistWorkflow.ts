/* eslint-disable @typescript-eslint/no-explicit-any */

import { postToWorkflow } from '@/lib/api';
import { formatPatientAge } from '@/lib/patientAge';
import {
  LAB_ORDER_WORKFLOW_ID,
  LAB_ORDER_FETCH_RESULT_ACTION,
  LAB_WORKLIST_DETAILS_WORKFLOW_ID,
  LAB_WORKLIST_SAVE_ACTION,
  LAB_WORKLIST_UPDATE_SPECIMEN_COMPLETE_ACTION
} from '@/config';

export type LabWorklistParameter = {
  id: string;
  parameterName: string;
  groupName: string;
  groupGdid: string;
  methodology: string;
  deltaValue: string;
  resultValue: string;
  unit: string;
  normalRange: string;
  comments: string;
  isHigh?: boolean;
  isLow?: boolean;
  status: string;
  resultStatus: string;
  resultType: string;
  expectedResult: string;
  isDrug: boolean;
  isCulture: boolean;
  specialReferenceFlag: boolean;
  specialReference: string;
  referenceLowerRange: string;
  referenceUpperRange: string;
  zoneSize: string;
  groupNotes?: string;
  groupComments?: string;
  groupInterpretation?: string;
  groupCommentsForReference?: string;
  groupRemarksForPrint?: string;
  ReferenceComments?: string;
  ReferenceRemarks?: string;
  checked?: boolean;
  dispatchedOn?: string;
  dispatchedBy?: string;
  worklistitem_GDID?: string;
  sortOrder?: number;
  humanlyPossibleFlag?: boolean;
};

export type LabWorklistGroup = {
  name: string;
  parameters: LabWorklistParameter[];
  notes?: string;
  comments?: string;
  interpretation?: string;
  commentsForReference?: string;
  remarksForPrint?: string;
  attachments?: {
    Id: number;
    Name: string;
    MimeType: string;
    FileFullPath: string;
    [key: string]: any;
  }[];
  subGroupAttachments?: Record<string, any[]>;
};

export type LabWorklistHeader = {
  patientName: string;
  age: string;
  gender: string;
  workorderId: string;
  referredBy: string;
  addedOn: string;
  paymentStatus: string;
  sampleCollectionStatus: string;
  patientGdid: string;
  organisationId: string;
};

export type SpecimenDetail = {
  id: string;
  specimenType: string;
  testNames: string;
  groupName: string;
  tubeName: string;
  tubeColor: string;
  status: string;
  collectionDateTime: string;
  collectedBy: string;
  acceptedDateTime: string;
  acceptedBy: string;
  notes: string;
};

export type LabWorklistDetails = {
  header: LabWorklistHeader;
  groups: LabWorklistGroup[];
  specimens: SpecimenDetail[];
  notes: string;
  comments: string;
  interpretation: string;
};

function str(...vals: any[]): string {
  for (const v of vals) {
    const s = String(v).trim();
    if (v != null && s !== '' && s !== 'undefined' && s !== 'null') return s;
  }
  return '';
}

export async function fetchLabWorklistDetails(workOrderGdid: string): Promise<{
  details: LabWorklistDetails | null;
  dispatchRecords: DispatchRecord[];
  error?: string;
}> {
  try {
    const apiRes = await postToWorkflow<any>(LAB_ORDER_WORKFLOW_ID, {
      action: LAB_ORDER_FETCH_RESULT_ACTION,
      workOrder_GDID: workOrderGdid,
      LabFlag: 'True'
    });

    if (apiRes.error) {
      return { details: null, dispatchRecords: [], error: apiRes.error };
    }

    const result = normalizeLabWorklistDetails(apiRes);



    return result;
  } catch (error: any) {
    return { details: null, dispatchRecords: [], error: error.message || 'Unknown error fetching lab worklist details' };
  }
}

export function normalizeLabWorklistDetails(apiRes: any): { details: LabWorklistDetails | null; dispatchRecords: DispatchRecord[]; error?: string } {
  try {
    let res = apiRes.data;
    if (!res) {
      res = apiRes.dispatchlist ? apiRes : apiRes;
    }

    if (typeof res === 'string') {
      try {
        res = JSON.parse(res);
      } catch (e) {
        console.error('Failed to parse apiRes.data as JSON:', e);
      }
    }

    let raw: any;
    let allObjects: any[] = [];
    let rawParams: any[] = [];

    // Check for the new structured response: [{ LabOders: "[...]", workList: "[...]", dispatchList: "[...]" }]
    let rawDispatch: any[] = [];
    if (Array.isArray(res) && res.length > 0 && res[0].LabOders && res[0].workList) {
      try {
        const labOrders = typeof res[0].LabOders === 'string' ? JSON.parse(res[0].LabOders) : res[0].LabOders;
        raw = Array.isArray(labOrders) ? labOrders[0] : labOrders;

        const wl = typeof res[0].workList === 'string' ? JSON.parse(res[0].workList) : res[0].workList;
        rawParams = Array.isArray(wl) ? wl : [];

        // Extract dispatch list from the same response object
        const dispatchKey = ['dispatchList', 'DispatchList', 'dispatch_list', 'Dispatch_List', 'dispatches', 'Dispatches']
          .find(k => res[0][k] != null);
        if (dispatchKey) {
          const dl = typeof res[0][dispatchKey] === 'string' ? JSON.parse(res[0][dispatchKey]) : res[0][dispatchKey];
          rawDispatch = Array.isArray(dl) ? dl : [];
        }
      } catch (e) {
        console.error('Failed to parse LabOders or workList from response:', e);
      }
    }

    // Fallback: Aggressive search for the main data key
    if (!raw) {
      const findData = (obj: any): any => {
        if (!obj || typeof obj !== 'object') return null;

        if (Array.isArray(obj)) {
          for (const item of obj) {
            const d = findData(item);
            if (d) return d;
          }
          return null;
        }

        if (typeof obj.LabOders === 'string' || Array.isArray(obj.LabOders)) return obj.LabOders;
        if (typeof obj.LabOrders === 'string' || Array.isArray(obj.LabOrders)) return obj.LabOrders;
        if (obj.data) {
          const d = findData(obj.data);
          if (d) return d;
        }
        return null;
      };

      const target = findData(res);

      if (target) {
        if (typeof target === 'string') {
          try {
            const parsed = JSON.parse(target);
            allObjects = Array.isArray(parsed) ? parsed : [parsed];
          } catch (e) {
            console.error('Failed to parse stringified target:', e);
          }
        } else if (Array.isArray(target)) {
          allObjects = target;
        }
        raw = allObjects[0];
      }

      if (!raw) {
        if (Array.isArray(res)) {
          allObjects = res;
          raw = res[0];
        } else {
          // Aggressive search for any array that might be the data
          const anyArray = Object.values(res).find(v => Array.isArray(v)) as any[];
          if (anyArray) {
            allObjects = anyArray;
            raw = anyArray[0];
          } else {
            raw = res.data || res.Table || res;
            allObjects = [raw];
          }
        }
      }
    }

    if (!raw || typeof raw !== 'object') {
      if (Array.isArray(res.dispatchlist)) {
        rawParams = res.dispatchlist;
        raw = rawParams[0] || {};
      } else {
        return { details: null, dispatchRecords: [], error: 'Invalid response format: data record not found' };
      }
    }

    // Normalize header using new fields while keeping old fallbacks
    const header: LabWorklistHeader = {
      patientName: [raw.Title, raw.Name, raw.Surname]
        .filter(val => val && String(val).trim() !== '' && String(val).toLowerCase() !== 'null' && String(val).toLowerCase() !== 'undefined')
        .join(' ') || str(raw.PatientName, raw.Name, raw.patientName),
      age:
        raw.Age != null && String(raw.Age).trim() !== ''
          ? formatPatientAge(
              {
                ageType: raw.AgeType,
                age: raw.Age,
                month: raw.Month,
                days: raw.Days,
              },
              'short',
            )
          : str(raw.age),
      gender: str(raw.Gender, raw.gender),
      workorderId: str(raw.WorkOrder_GDID, raw.WorkOrderID, raw.WorkorderID),
      referredBy: str(raw.RefferedBy_NetworkName, raw.ReferredBy, raw.referredBy),
      addedOn: str(raw.OrderDateTime, raw.CreatedOn, raw.AddedOn, raw.Added_On),
      paymentStatus: str(raw.PaymentSatus, raw.PaymentStatus, raw.paymentStatus),
      sampleCollectionStatus: str(raw.OrderStatus, raw.SampleCollectionStatus, raw.sampleCollectionStatus),
      patientGdid: str(raw.Patient_GDID, raw.patientGdid),
      organisationId: str(raw.OrganizationID, raw.Organization_GDID, raw.OrganisationGDID, raw.organizationGdid, raw.organisationId, raw.OrganisationID),
    };

    if (!header.patientName && raw.Title) {
      header.patientName = raw.Title + ' (No Name)';
    }

    // Normalize parameters
    if (rawParams.length === 0) {
      // 1. Check if parameters are nested in the main object
      // 2. Check if parameters are the rest of the objects in a flat array
      rawParams = Array.isArray(raw.Parameters) ? raw.Parameters : [];

      if (rawParams.length === 0 && allObjects.length > 1) {
        rawParams = allObjects.slice(1);
      }

      // If still no parameters, try to look for another key that might hold them
      if (rawParams.length === 0) {
        const paramKeys = ['Tests', 'TestResults', 'Records', 'dispatchlist', 'parameters'];
        for (const k of paramKeys) {
          if (Array.isArray(raw[k])) {
            rawParams = raw[k];
            break;
          }
          if (Array.isArray(res[k])) {
            rawParams = res[k];
            break;
          }
        }
      }

      // specific fallback for SelectedTests string formatting: "Test1, Test2"
      if (rawParams.length === 0 && raw.SelectedTests && typeof raw.SelectedTests === 'string') {
        const parts = raw.SelectedTests.split(',').map((s: string) => s.trim()).filter(Boolean);
        rawParams = parts.map((tName: string, idx: number) => ({
          ParameterID: `test-${idx}-${Math.random().toString().slice(2, 6)}`,
          ParameterName: tName,
        }));
      }
    }

    const groupsMap: Record<string, { params: LabWorklistParameter[], raw: any[] }> = {};

    rawParams.forEach((p: any) => {
      const dept = str(p.Department, p.department) || 'General';
      if (!groupsMap[dept]) groupsMap[dept] = { params: [], raw: [] };

      let rawRange = str(p.SpecialReference, p.NormalRange, p.normalRange);
      if (rawRange) {
        // Strip HTML tags using regex
        rawRange = rawRange.replace(/<\/?[^>]+(>|$)/g, "");
      }

      if (!rawRange && (p.ReferenceLowerRange || p.ReferenceUpperRange)) {
        rawRange = `${p.ReferenceLowerRange || ''} - ${p.ReferenceUpperRange || ''}`.trim();
        if (rawRange === '-') rawRange = '';
      }

      groupsMap[dept].params.push({
        id: str(p.rowID, p.ParameterID, p.parameterID),
        parameterName: str(p.ProductName, p.ParameterName, p.parameterName, p.TestName),
        groupName: str(p.GroupName, p.groupName, ''),
        groupGdid: str(p.Group_GDID, p.group_GDID, p.groupGdid, ''),
        methodology: str(p.Methodology, p.methodology, ''),
        deltaValue: str(p.DeltaResult, p.DeltaValue, p.deltaValue),
        resultValue: str(p.Result, p.ResultValue, p.resultValue),
        unit: str(p.ReportingUnit, p.Unit, p.unit),
        normalRange: rawRange,
        comments: str(p.Comment, p.Comments, p.comments),
        isHigh: str(p.ResultStatus, p.Status, p.TestStatus)?.toLowerCase() === 'high',
        status: str(p.TestStatus, p.ItemStatus, p.Status, p.ResultStatus, 'pending'),
        resultStatus: str(p.ResultStatus, ''),
        resultType: str(p.ResultType, 'Text'),
        expectedResult: str(p.ExpectedResult, ''),
        isDrug: str(p.IsDrug, p.isDrug, '').toLowerCase() === 'yes',
        isCulture: str(p.IsCulture, p.isCulture, '').toLowerCase() === 'yes',
        specialReferenceFlag: str(p.SpecialReferenceFlag, p.specialReferenceFlag, '').toLowerCase() === 'true',
        specialReference: str(p.SpecialReference, p.specialReference, ''),
        referenceLowerRange: str(p.ReferenceLowerRange, p.referenceLowerRange, ''),
        referenceUpperRange: str(p.ReferenceUpperRange, p.referenceUpperRange, ''),
        zoneSize: str(p.ZoneSize, p.zoneSize, ''),
        groupNotes: str(p.Notes, p.notes, p.GroupNotes, p.groupNotes),
        groupComments: str(p.GroupComments, p.groupComments, p.Comments, p.comments),
        groupInterpretation: str(p.Interpretation, p.interpretation, p.GroupInterpretation, p.groupInterpretation),
        groupCommentsForReference: str(p.ReferenceComments, p.referenceComments, p.GroupCommentsForReference, p.groupCommentsForReference),
        groupRemarksForPrint: str(p.ReferenceRemarks, p.referenceRemarks, p.GroupRemarksForPrint, p.groupRemarksForPrint),
        ReferenceComments: str(p.ReferenceComments, p.referenceComments, p.GroupCommentsForReference, p.groupCommentsForReference),
        ReferenceRemarks: str(p.ReferenceRemarks, p.referenceRemarks, p.GroupRemarksForPrint, p.groupRemarksForPrint),
        dispatchedOn: str(p.DispatchedOn, p.DispatchDate, p.dispatchedOn, p['done on'], p.done_on, p.dispatched_on, p.Dispatched_On, p.DoneOn),
        dispatchedBy: str(p.DispatchedBy, p.DispBy, p.dispatchedBy, p['done by'], p.done_by, p.dispatched_by, p.Dispatched_By, p.DoneBy),
        worklistitem_GDID: str(p.WorklistItem_GDID, p.worklistitem_GDID, p.worklistitemGdid, ''),
        sortOrder: p.SortOrder != null && String(p.SortOrder).trim() !== '' ? Number(p.SortOrder) : undefined,
        humanlyPossibleFlag: (p.HumanlyPossibleFlag !== undefined && p.HumanlyPossibleFlag !== null)
          ? (String(p.HumanlyPossibleFlag).toLowerCase() !== 'false' && p.HumanlyPossibleFlag !== false)
          : (p.humanlyPossibleFlag !== undefined && p.humanlyPossibleFlag !== null)
            ? (String(p.humanlyPossibleFlag).toLowerCase() !== 'false' && p.humanlyPossibleFlag !== false)
            : true,
      });
      groupsMap[dept].raw.push(p);
    });

    const groups: LabWorklistGroup[] = Object.entries(groupsMap).map(([name, { params, raw }]) => {
      const first = raw[0];
      
      let attachments: any[] = [];
      // Look through all parameters in the group for the 'Out' field (in case it's not on the first one)
      for (const p of raw) {
        const outField = p.Out || p.out || p.OUT || p.attachments || p.Attachments;
        if (outField) {
          if (typeof outField === 'string') {
            try {
              attachments = JSON.parse(outField);
              break; // Found it, stop looking
            } catch (e) {
              console.error('Failed to parse attachments from Out field:', e);
            }
          } else if (Array.isArray(outField)) {
            attachments = outField;
            break; // Found it, stop looking
          }
        }
      }

      return {
        name,
        parameters: params,
        notes: str(first.Notes, first.notes),
        comments: str(first.GroupComments, first.groupComments),
        interpretation: str(first.Interpretation, first.interpretation),
        commentsForReference: str(first.ReferenceComments, first.referenceComments),
        remarksForPrint: str(first.Remarks, first.ReferenceRemarks, first.remarks),
        attachments: attachments.length > 0 ? attachments : undefined,
      };
    });

    // Parse specimens if available
    let specimens: SpecimenDetail[] = [];
    const rawSpecimensStr = res.specimens || (Array.isArray(res) && res[0]?.specimens);
    if (rawSpecimensStr && typeof rawSpecimensStr === 'string') {
      try {
        const parsedSpecimens = JSON.parse(rawSpecimensStr);
        specimens = (Array.isArray(parsedSpecimens) ? parsedSpecimens : []).map((s: any) => ({
          id: str(s.rowID, s.Specimen_GDID),
          specimenType: str(s.SpecimenType, ''),
          testNames: str(s.TestName, ''),
          groupName: str(s.GroupName, ''),
          tubeName: str(s.TubeName, ''),
          tubeColor: str(s.TubeColor, ''),
          status: str(s.Status, 'Pending'),
          collectionDateTime: str(s.CollectionDateTime, ''),
          collectedBy: str(s.CollectedBy_UserName, s.CollectedBy, ''),
          acceptedDateTime: str(s.ReceivedDateTime, s.AcceptedDateTime, s.AccessionDateTime, ''),
          acceptedBy: str(s.ReceivedBy_UserName, s.AcceptedBy_UserName, s.AcceptedBy, s.AccessionBy_UserName, ''),
          notes: str(s.Notes, ''),
        }));
      } catch (e) {
        console.error('Failed to parse specimens:', e);
      }
    }

    return {
      details: {
        header,
        groups,
        specimens,
        notes: str(raw.Notes, raw.notes),
        comments: str(raw.GlobalComments, raw.globalComments),
        interpretation: str(raw.Interpretation, raw.interpretation),
      },
      dispatchRecords: normalizeDispatchRecords(rawDispatch),
    };
  } catch (err: any) {
    return { details: null, dispatchRecords: [], error: err.message || 'Error normalizing details' };
  }
}

export async function saveLabWorklistResults(payload: {
  workOrderGdid: string;
  results: { parameterId: string; value: string; comments: string }[];
  notes: string;
  globalComments: string;
  interpretation: string;
}): Promise<{ error?: string }> {
  try {
    const res = await postToWorkflow(LAB_WORKLIST_DETAILS_WORKFLOW_ID, {
      action: LAB_WORKLIST_SAVE_ACTION,
      workOrder_GDID: payload.workOrderGdid,
      results: JSON.stringify(payload.results),
      notes: payload.notes,
      globalComments: payload.globalComments,
      interpretation: payload.interpretation,
    });

    if (res && (res as any).error) {
      return { error: (res as any).error };
    }

    return {};
  } catch (err: any) {
    return { error: err.message || 'Unknown error saving worklist results' };
  }
}

export async function saveAndCalculateLabWorklist(
  workOrderGdid: string,
  checkCalculate?: string
): Promise<{ error?: string; completed?: boolean }> {
  try {
    const payload: Record<string, any> = {
      action: 'saveCalculate',
      workOrder_GDID: workOrderGdid,
    };
    if (checkCalculate) {
      payload.checkCalculate = checkCalculate;
    }
    const { data, error } = await postToWorkflow<any>(LAB_ORDER_WORKFLOW_ID, payload);

    if (error) {
      return { error: typeof error === 'string' ? error : 'Unknown error during save and calculate' };
    }

    let isCompleted = false;
    if (data != null) {
      if (typeof data === 'string') {
        isCompleted = data.toLowerCase().includes('completed');
      } else if (typeof data === 'object') {
        const strVal = JSON.stringify(data).toLowerCase();
        isCompleted = strVal.includes('completed');
      }
    }

    return { completed: isCompleted };
  } catch (err: any) {
    return { error: err.message || 'Unknown error during save and calculate' };
  }
}

export async function updateSpecimenComplete(
  specimenIds: string[],
  workOrderGdid: string
): Promise<{ error?: string }> {
  try {
    const res = await postToWorkflow(LAB_ORDER_WORKFLOW_ID, {
      action: 'updateSpecimen',
      Button: 'MarkasCompleted',
      dna_filter_val: workOrderGdid,
      rowcount: specimenIds.length,
      rows: specimenIds.map(id => ({ rowID: id }))
    });

    if (res && (res as any).error) {
      return { error: (res as any).error };
    }

    return {};
  } catch (err: any) {
    return { error: err.message || 'Unknown error updating specimen completion' };
  }
}

export async function updateSpecimenAccepted(
  specimenIds: string[],
  workOrderGdid: string
): Promise<{ error?: string }> {
  try {
    const res = await postToWorkflow(LAB_ORDER_WORKFLOW_ID, {
      action: 'updateSpecimen',
      Button: 'MarkasAccepted',
      dna_filter_val: workOrderGdid,
      rowcount: specimenIds.length,
      rows: specimenIds.map(id => ({ rowID: id }))
    });

    if (res && (res as any).error) {
      return { error: (res as any).error };
    }

    return {};
  } catch (err: any) {
    return { error: err.message || 'Unknown error updating specimen accepted' };
  }
}

export async function uncollectSpecimen(
  workOrderGdid: string,
  specimenType: string
): Promise<{ error?: string }> {
  try {
    const res = await postToWorkflow(LAB_ORDER_WORKFLOW_ID, {
      action: 'updateSpecimen',
      dna_filter_val: workOrderGdid,
      type: specimenType,
      case: 'uncollect',
    });

    if (res && (res as any).error) {
      return { error: (res as any).error };
    }

    return {};
  } catch (err: any) {
    return { error: err.message || 'Unknown error uncollecting specimen' };
  }
}

export async function updateResultStatus(payload: {
  workOrderGdid: string;
  rowID: string;
  resultStatus: string;
}): Promise<{ error?: string }> {
  try {
    const res = await postToWorkflow(LAB_ORDER_WORKFLOW_ID, {
      action: 'updateResultStatus',
      workorder_GDID: payload.workOrderGdid,
      rowID: payload.rowID,
      resultStatus: payload.resultStatus,
    });

    if (res && (res as any).error) {
      return { error: (res as any).error };
    }

    return {};
  } catch (err: any) {
    return { error: err.message || 'Unknown error updating result status' };
  }
}
export async function validateApproval(
  workOrderGdid: string,
  parameterIds: string[]
): Promise<{ success: boolean; message?: string; error?: string; htmlError?: string | null }> {
  try {
    const res = await postToWorkflow(LAB_ORDER_WORKFLOW_ID, {
      action: 'sendToApproval',
      workorder_GDID: workOrderGdid,
      rowID: parameterIds.join(',')
    });

    if (res && (res as any).error) {
      return { success: false, error: (res as any).error };
    }

    // Check if response indicates "no errors"
    const data = (res as any).data;
    const firstRow = Array.isArray(data) ? data[0] : (data || res);

    const successMsg = String(firstRow?.erros || firstRow?.errors || '').toLowerCase();

    if (successMsg.includes('no errors') || successMsg === 'success') {
      return { success: true, message: 'No errors found.' };
    }

    // Check for HTML errors in 'errors' or 'erros' field
    const htmlError = firstRow?.errors || (typeof firstRow?.erros === 'string' && firstRow.erros.includes('<li') ? firstRow.erros : null);

    if (htmlError) {
      return { success: false, htmlError };
    }

    const msg = firstRow?.message || firstRow?.Status || firstRow?.erros || '';
    return { success: false, message: msg || 'Validation failed' };
  } catch (err: any) {
    return { success: false, error: err.message || 'Unknown error during validation' };
  }
}

export async function undispatchParameter(
  workOrderGdid: string,
  dispatchGdid: string
): Promise<{ success?: boolean; error?: string }> {
  try {
    const { error } = await postToWorkflow(LAB_ORDER_WORKFLOW_ID, {
      action: 'unDispatch',
      workorder_GDID: workOrderGdid,
      Dispatch_GDID: dispatchGdid
    });

    if (error) return { error };
    return { success: true };
  } catch (err: any) {
    return { error: err.message || 'Unknown error during undispatch' };
  }
}

export type DispatchRecord = {
  rowID: string;
  dispatchGdid: string;
  txID: string;
  workOrderGdid: string;
  dispatchList: string;        // comma-separated test names from DispatchList
  dispatchListGdid: string;    // comma-separated GDIDs from DispatchList_GDID
  fileID: string;
  doneBy: string;
  doneOn: string;
  html: string | null;
};

export function normalizeDispatchRecords(raw: any): DispatchRecord[] {
  const arr = Array.isArray(raw) ? raw : (raw?.data ? (Array.isArray(raw.data) ? raw.data : []) : []);
  return arr
    .filter((item: any) => item && (item.Dispatch_GDID || item.DispatchList))
    .map((item: any): DispatchRecord => ({
      rowID: str(item.rowID, ''),
      dispatchGdid: str(item.Dispatch_GDID, ''),
      txID: str(item.TxID, ''),
      workOrderGdid: str(item.WorkOrder_GDID, ''),
      dispatchList: str(item.DispatchList, ''),
      dispatchListGdid: str(item.DispatchList_GDID, ''),
      fileID: str(item.FileID, ''),
      doneBy: str(item.DoneBy, ''),
      doneOn: str(item.DoneOn, ''),
      html: item.HTML || item.Html || item.html || null,
    }));
}

export async function fetchDispatchRecords(workOrderGdid: string): Promise<{
  records: DispatchRecord[];
  error?: string;
}> {
  try {
    const res = await postToWorkflow<any>(LAB_ORDER_WORKFLOW_ID, {
      action: 'getDispatchList',
      workorder_GDID: workOrderGdid,
    });
    if (res.error) return { records: [], error: res.error };
    const records = normalizeDispatchRecords(res.data ?? res);
    return { records };
  } catch (err: any) {
    return { records: [], error: err.message || 'Unknown error fetching dispatch records' };
  }
}

export async function viewDispatchFile(
  workOrderGdid: string,
  dispatchList: string
): Promise<{ data?: any; error?: string }> {
  try {
    const res = await postToWorkflow(LAB_ORDER_WORKFLOW_ID, {
      action: 'viewDispatchFile',
      workorder_GDID: workOrderGdid,
      dispatchList: dispatchList
    });
    return res;
  } catch (err: any) {
    return { error: err.message || 'Unknown error viewing dispatch file' };
  }
}

export async function viewDispatchReport(
  workOrderGdid: string,
  checkedIds: string
): Promise<{ data?: any; error?: string }> {
  try {
    const res = await postToWorkflow(LAB_ORDER_WORKFLOW_ID, {
      action: 'viewDispatch',
      workorder_GDID: workOrderGdid,
      CheckedIds: checkedIds,
    });
    if (res.error) return { error: res.error };
    return { data: res.data };
  } catch (err: any) {
    return { error: err.message || 'Unknown error viewing dispatch report' };
  }
}

export async function dispatchWorklist(
  workOrderGdid: string,
  groupGdid: string,
  status: string = 'Approved'
): Promise<{ success?: boolean; error?: string; data?: any }> {
  try {
    const res = await postToWorkflow(LAB_ORDER_WORKFLOW_ID, {
      action: 'Dispatch',
      workorder_GDID: workOrderGdid,
      Group_GDID: groupGdid,
      status: status
    });

    if (res.error) return { error: res.error };
    return { success: true, data: res.data };
  } catch (err: any) {
    return { error: err.message || 'Unknown error during dispatch' };
  }
}

export async function sendWorklistForApproval(
  workOrderGdid: string,
  parameterIds: string[],
  sendWhatsapp: boolean
): Promise<{ error?: string }> {
  try {
    const res = await postToWorkflow(LAB_ORDER_WORKFLOW_ID, {
      action: 'SendtoApprove',
      btntext: 'SendtoApprove',
      workorder_GDID: workOrderGdid,
      rowID: parameterIds.join(','),
      whatsappbutton: sendWhatsapp ? '1' : 'False',
      isFinal: 'True' // Assuming this flag tells the backend to finalize
    });

    if (res && (res as any).error) {
      return { error: (res as any).error };
    }

    return {};
  } catch (err: any) {
    return { error: err.message || 'Unknown error sending to approval' };
  }
}

export async function approveTests(
  workOrderGdid: string,
  parameterIds: string[]
): Promise<{ success?: boolean; error?: string }> {
  try {
    const { error } = await postToWorkflow(LAB_ORDER_WORKFLOW_ID, {
      action: 'SendtoApprove',
      btntext: 'Approve',
      workorder_GDID: workOrderGdid,
      rowID: parameterIds.join(',')
    });

    if (error) return { error };
    return { success: true };
  } catch (err: any) {
    return { error: err.message || 'Unknown error during approval' };
  }
}

export async function rejectTests(
  workOrderGdid: string,
  parameterIds: string[]
): Promise<{ success?: boolean; error?: string }> {
  try {
    const { error } = await postToWorkflow(LAB_ORDER_WORKFLOW_ID, {
      action: 'SendtoApprove',
      btntext: 'Decline',
      workorder_GDID: workOrderGdid,
      rowID: parameterIds.join(',')
    });

    if (error) return { error };
    return { success: true };
  } catch (err: any) {
    return { error: err.message || 'Unknown error during rejection' };
  }
}

export async function fetchCultureItems(
  workOrderGdid: string,
  groupGdid: string
): Promise<{ data?: any[]; error?: string }> {
  try {
    const res = await postToWorkflow<any>(LAB_ORDER_WORKFLOW_ID, {
      action: 'CultureAdd',
      WorkOrder_GDID: workOrderGdid,
      Group_GDID: groupGdid,
    });
    if (res.error) return { error: res.error };

    let raw: any[] = [];
    if (Array.isArray(res.data)) raw = res.data;
    else if (Array.isArray(res)) raw = res;
    else if (res?.data && typeof res.data === 'object') {
      const vals = Object.values(res.data);
      const arr = vals.find(v => Array.isArray(v)) as any[];
      if (arr) raw = arr;
    }
    return { data: raw };
  } catch (err: any) {
    return { error: err.message || 'Error fetching culture items' };
  }
}

export async function saveCultureItems(
  workOrderGdid: string,
  groupGdid: string,
  selectedRowIds: string[],
  selectedProductGdids?: string[]
): Promise<{ success?: boolean; error?: string }> {
  try {
    const { error } = await postToWorkflow(LAB_ORDER_WORKFLOW_ID, {
      action: 'CultureAddToWorklist',
      WorkOrder_GDID: workOrderGdid,
      Group_GDID: groupGdid,

      ...(selectedProductGdids && {
        product_GDID: selectedProductGdids.join(','),
        checkedOrder: selectedProductGdids.map((id) => ({ Id: id })),
      }),
      Button: 'Add'
    });
    if (error) return { error };
    return { success: true };
  } catch (err: any) {
    return { error: err.message || 'Error saving culture items' };
  }
}

export async function deleteCulture(
  worklistItemGdid: string
): Promise<{ success?: boolean; error?: string }> {
  try {
    const { error } = await postToWorkflow(LAB_ORDER_WORKFLOW_ID, {
      action: 'DeleteCulture',
      worklistitem_GDID: worklistItemGdid
    });
    if (error) return { error };
    return { success: true };
  } catch (err: any) {
    return { error: err.message || 'Error deleting culture item' };
  }
}

export async function fetchHistopathologyImages(
  workOrderGdid: string,
  groupId: string,
  organisationId: string
): Promise<{ data?: any[]; error?: string }> {
  try {
    const { ensurePatient360MultipartWorkflowBearerToken } = await import('@/lib/patient360VisitMultipartWorkflow');
    const { WORKFLOW_TRIGGER_URL } = await import('@/config');

    const tokenResult = await ensurePatient360MultipartWorkflowBearerToken();
    if ('error' in tokenResult) return { error: tokenResult.error };

    const url = `${WORKFLOW_TRIGGER_URL.replace(/\/+$/, '')}/wf-histopatholgyfile`;

    const formData = new FormData();
    formData.append('action', 'load');
    formData.append('workOrderGdid', workOrderGdid);
    formData.append('group_id', groupId);
    formData.append('organisation_id', organisationId);

    const res = await fetch(url, {
      method: 'POST',
      body: formData,
      credentials: 'include',
      headers: {
        Authorization: `Bearer ${tokenResult.token}`,
      },
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      return { error: errText || `HTTP error ${res.status}` };
    }

    let raw: any[] = [];
    try {
      const data = await res.json();
      if (Array.isArray(data)) raw = data;
      else if (data && typeof data === 'object') {
        const vals = Object.values(data);
        const arr = vals.find(v => Array.isArray(v)) as any[];
        if (arr) raw = arr;
      }
    } catch (e) {
      return { error: 'Failed to parse response' };
    }

    // check if it's nested in Out
    if (raw.length > 0 && raw[0].Out && typeof raw[0].Out === 'string') {
      try {
        const parsed = JSON.parse(raw[0].Out);
        if (Array.isArray(parsed)) raw = parsed;
      } catch (e) {}
    }

    return { data: raw };
  } catch (err: any) {
    return { error: err.message || 'Error fetching images' };
  }
}

export async function deleteHistopathologyImage(
  fileId: number | string,
  workOrderGdid: string,
  groupId: string,
  organisationId: string
): Promise<{ success?: boolean; error?: string }> {
  try {
    const { ensurePatient360MultipartWorkflowBearerToken } = await import('@/lib/patient360VisitMultipartWorkflow');
    const { WORKFLOW_TRIGGER_URL } = await import('@/config');

    const tokenResult = await ensurePatient360MultipartWorkflowBearerToken();
    if ('error' in tokenResult) return { error: tokenResult.error };

    const url = `${WORKFLOW_TRIGGER_URL.replace(/\/+$/, '')}/wf-histopatholgyfile`;

    const formData = new FormData();
    formData.append('action', 'delete');
    formData.append('Id', String(fileId));
    formData.append('workOrderGdid', workOrderGdid);
    formData.append('group_id', groupId);
    formData.append('organisation_id', organisationId);

    const res = await fetch(url, {
      method: 'POST',
      body: formData,
      credentials: 'include',
      headers: {
        Authorization: `Bearer ${tokenResult.token}`,
      },
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      return { error: errText || `HTTP error ${res.status}` };
    }

    return { success: true };
  } catch (err: any) {
    return { error: err.message || 'Error deleting image' };
  }
}

