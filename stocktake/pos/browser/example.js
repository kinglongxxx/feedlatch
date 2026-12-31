'use strict'
const titles = ['Item Name','Barcode','Category','Quantity','Low Sell Qty','Reorder Level','Stock Location','Wholesale Price','Retail Price','Subtotal']
const names = ['item_name','item_number','category','quantity','low_sell_quantity','reorder_level','location_name','cost_price','unit_price','subtotal']
const records=[
 ['Case of 12','000874','Case','2','24','1','East','$36.00','$60.00','$72.00'],
 ['Case of 12','000874','Case','1','12','1','West','$36.00','$60.00','$36.00'],
 ['Lamp','LAMP-204','Fixture','12','12','4','East','$18.50','$49.00','$222.00'],
 ['Lamp','LAMP-204','Fixture','7','7','4','West','$18.50','$49.00','$129.50'],
 ['Tray','TRAY-040','Kitchen','6','6','1','West','$8.00','$16.00','$48.00'],
 ['Hook','HOOK-007','Accessories','20','20','8','East','$1.25','$4.50','$25.00'],
 ['Bowl','BOWL-026','Kitchen','8','8','2','West','','$9.00','']
]
const edges=[
 ['Blank barcode',null,'Test','1','1','1','East','$1.00','$2.00','$1.00'],
 ['Negative stock','000010','Test','-2','-2','1','West','$1.00','$2.00','-$2.00'],
 ['Decimal quantity','000011','Test','2.50','2.50','1','East','$2.00','$3.00','$5.00'],
 ['Long code','12345678901234567890','Test','5','5','1','West','$1.00','$2.00','$5.00']
]
const table=$('#table')
const field=document.getElementById('example')
const result=document.getElementById('result')
function start(){
 const id=field.value
 const data=(id==='edge'?edges:records).map(row=>Object.fromEntries(names.map((field,i)=>[field,row[i]])))
 const columns=names.map((field,i)=>({field,title:titles[i],visible:!(id==='hidden'&&field==='location_name')}))
 if (table.data('bootstrap.table')) table.bootstrapTable('destroy')
 table.bootstrapTable({data,columns,sortable:true,showExport:true,exportDataType:'all',exportTypes:['csv','json'],pagination:true,pageSize:3,showColumns:true,escape:true,search:true,searchText:id==='search'?'Lamp':'',exportOptions:{fileName:'qa-'+id},onExportSaved(rows){result.textContent='Export event, '+rows.length+' rows.'}})
 result.textContent='Table ready. '+table.bootstrapTable('getData').length+' matching rows.'
}
field.addEventListener('change',start)
document.getElementById('emit').addEventListener('click',()=>table.bootstrapTable('exportTable',{type:'csv'}))
start()
