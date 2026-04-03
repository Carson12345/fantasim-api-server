const { v4: uuidv4 } = require('uuid');

class CRUD {
    constructor(Model) {
        this.ObjectModel = Model
    }

    async createObject({body}) {
        const newObject = new this.ObjectModel({
            ... body
        });

        const doc = await newObject.save();

        return doc;
    }

    async findOneObject({
        query,
        projection
    }) {
        const obj = await this.ObjectModel.findOne(query,projection).lean();

        return obj;
    }

    async aggregateObjects({
        query
    }) {
        const result = await this.ObjectModel.aggregate(query);
        return result;
    };

    async findObjects ({
        query,
        projection,
        page,
        pageSize = 20,
        sort = null
    }) {
        const result = {
            rows: [],
            page: 1,
            total: 0,
            morePage: false
        };

        const total = await this.ObjectModel.countDocuments(query);

        const records = await this.ObjectModel.aggregate([
            {
                $match: query
            },
            ... (projection ? [
                {
                    $project: projection
                }
            ] : [])
            ,
            ... (sort ? [
                {
                    $sort: sort
                }
            ] : []),
            ... (page ? [
                {
                    $skip: (page - 1) * pageSize
                },
                {
                    $limit: pageSize
                }
            ] : [])
        ]);

        result.rows = records;
        result.total = total;
        result.page = page;
        result.totalNumOfPage = Math.ceil(total / pageSize);

        return result;
    }
    
    async countObjects ({
        query
    }) {
        const total = await this.ObjectModel.countDocuments(query);

        return total;
    }

    async updateObjects({
        query,
        updateBody = {}
    }) {
        const obj = await this.ObjectModel.updateMany(query, {
            ... updateBody
        });
        return obj;
    }

    async updateOneObject({
        query,
        updateBody = {}
    }) {
        const obj = await this.ObjectModel.findOneAndUpdate(query,{
            ... updateBody
        },{
            new: true
        });

        return obj;
    }

    async deleteObjects({
        query
    }) {
        if (Object.keys(query || {}).length === 0) {
            throw "query_is_empty";
        }
        await this.ObjectModel.deleteMany(query);
    }

    async deleteOneObject({
        query
    }) {
        if (Object.keys(query || {}).length === 0) {
            throw "query_is_empty";
        }
        await this.ObjectModel.findOneAndDelete(query);
    }

}

module.exports = CRUD